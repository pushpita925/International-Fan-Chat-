import { auth } from './firebase';

export type WsEventHandler = (event: { type: string; room?: string; payload: unknown }) => void;

class RealtimeClient {
  private ws: WebSocket | null = null;
  private rooms = new Set<string>();
  private handlers = new Set<WsEventHandler>();
  private reconnectTimer: number | null = null;
  private shouldRun = false;

  start(): void {
    this.shouldRun = true;
    this.connect();
  }

  stop(): void {
    this.shouldRun = false;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }

  subscribe(handler: WsEventHandler): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  joinRoom(room: string): void {
    this.rooms.add(room);
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'join', room }));
    }
  }

  leaveRoom(room: string): void {
    this.rooms.delete(room);
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave', room }));
    }
  }

  private async connect(): Promise<void> {
    if (!this.shouldRun || this.ws?.readyState === WebSocket.OPEN) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    this.ws = ws;

    ws.onopen = async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (token) {
          ws.send(JSON.stringify({ type: 'auth', token }));
        }
      } catch {
        // Ignore auth token error on reconnect
      }
    };

    ws.onmessage = (evt) => {
      try {
        const data = JSON.parse(String(evt.data)) as {
          type: string;
          room?: string;
          payload: unknown;
        };
        if (data.type === 'auth:ok') {
          for (const room of this.rooms) {
            ws.send(JSON.stringify({ type: 'join', room }));
          }
          return;
        }
        for (const h of this.handlers) h(data);
      } catch {
        // Ignore malformed packets
      }
    };

    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      if (this.shouldRun) {
        this.reconnectTimer = window.setTimeout(() => this.connect(), 3500);
      }
    };
  }
}

export const realtimeClient = new RealtimeClient();
