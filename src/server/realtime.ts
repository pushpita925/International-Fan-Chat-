import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { adminAuth } from '../lib/firebase-admin.ts';
import { syncFirebaseUser } from '../middleware/auth.ts';

interface ClientMeta {
  ws: WebSocket;
  userId?: number;
  rooms: Set<string>;
}

const clients = new Set<ClientMeta>();

export function attachWebSocketServer(httpServer: HttpServer): void {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws) => {
    const meta: ClientMeta = { ws, rooms: new Set() };
    clients.add(meta);

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          token?: string;
          room?: string;
        };

        if (msg.type === 'auth' && msg.token) {
          const decoded = await adminAuth.verifyIdToken(msg.token);
          const dbUser = await syncFirebaseUser(decoded);
          meta.userId = dbUser.id;
          meta.rooms.add(`user:${dbUser.id}`);
          ws.send(JSON.stringify({ type: 'auth:ok', userId: dbUser.id }));
          return;
        }

        if (msg.type === 'join' && msg.room && meta.userId) {
          meta.rooms.add(msg.room);
          return;
        }

        if (msg.type === 'leave' && msg.room) {
          meta.rooms.delete(msg.room);
        }
      } catch {
        // Ignore malformed packets safely
      }
    });

    ws.on('close', () => {
      clients.delete(meta);
    });
  });
}

export function broadcastToRoom(room: string, event: string, payload: unknown): void {
  const serialized = JSON.stringify({ type: event, room, payload });
  for (const client of clients) {
    if (client.rooms.has(room) && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

export function notifyUserRealtime(userId: number, payload: unknown): void {
  broadcastToRoom(`user:${userId}`, 'notification:new', payload);
}
