import { useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { Avatar } from '../components/Avatar';
import { formatRelativeTime, type AppRoute, type NotificationItem, type PublicUser } from '../types';

export function NotificationsView({
  onNavigate,
  onClearUnread,
  onToast,
}: {
  onNavigate: (r: AppRoute) => void;
  onClearUnread: () => void;
  onToast: (msg: string) => void;
}) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [requests, setRequests] = useState<Array<{ user: PublicUser; createdAt: string }>>([]);

  const load = async () => {
    const [nRes, rRes] = await Promise.all([
      authFetch('/api/notifications'),
      authFetch('/api/follows/requests'),
    ]);
    if (nRes.ok) {
      const nd = await nRes.json();
      setItems(nd.notifications ?? []);
    }
    if (rRes.ok) {
      const rd = await rRes.json();
      setRequests(rd.requests ?? []);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const markAllRead = async () => {
    await authFetch('/api/notifications/read', { method: 'PATCH' });
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    onClearUnread();
  };

  const handleFollowRequest = async (followerId: number, action: 'ACCEPT' | 'REJECT') => {
    const res = await authFetch('/api/follows/requests', {
      method: 'POST',
      body: JSON.stringify({ followerId, action }),
    });
    if (res.ok) {
      setRequests((prev) => prev.filter((r) => r.user.id !== followerId));
      onToast(action === 'ACCEPT' ? 'Follow request accepted.' : 'Follow request removed.');
    }
  };

  const openEntity = (n: NotificationItem) => {
    if (n.entityType === 'POST' && n.entityId) {
      onNavigate({ view: 'post', postId: n.entityId });
    } else if (n.entityType === 'CONVERSATION' && n.entityId) {
      onNavigate({ view: 'messages', convId: n.entityId });
    } else if (n.actor?.username) {
      onNavigate({ view: 'profile', username: n.actor.username });
    } else if (n.type === 'PREMIUM_ACTIVE') {
      onNavigate({ view: 'premium' });
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-5 space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-ink">Notifications</h1>
        <button
          type="button"
          onClick={markAllRead}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:underline"
        >
          <CheckCheck className="w-4 h-4" /> Mark all read
        </button>
      </div>

      {requests.length > 0 && (
        <div className="bg-surface border border-hairline rounded-2xl p-4 space-y-3">
          <div className="text-sm font-semibold text-ink">Pending follow requests</div>
          {requests.map((r) => (
            <div key={r.user.id} className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onNavigate({ view: 'profile', username: r.user.username })}
                className="flex items-center gap-2.5 min-w-0 text-left"
              >
                <Avatar src={r.user.avatarUrl} name={r.user.displayName} size={36} />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">{r.user.displayName}</div>
                  <div className="text-xs text-ink-subtle truncate">@{r.user.username}</div>
                </div>
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleFollowRequest(r.user.id, 'ACCEPT')}
                  className="px-3 py-1.5 rounded-xl bg-brand text-white text-xs font-semibold"
                >
                  Accept
                </button>
                <button
                  type="button"
                  onClick={() => void handleFollowRequest(r.user.id, 'REJECT')}
                  className="px-3 py-1.5 rounded-xl border border-hairline text-xs text-ink-muted"
                >
                  Decline
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="bg-surface border border-hairline rounded-2xl divide-y divide-hairline overflow-hidden">
        {items.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink-subtle space-y-2">
            <Bell className="w-6 h-6 mx-auto text-brand/60" />
            <p>You&apos;re all caught up.</p>
          </div>
        ) : (
          items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => openEntity(n)}
              className={`w-full text-left px-4 py-3.5 flex items-center gap-3 hover:bg-tint transition-colors ${
                n.isRead ? '' : 'bg-brand-soft/45'
              }`}
            >
              <Avatar src={n.actor?.avatarUrl} name={n.actor?.displayName ?? 'IFC'} size={36} />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-ink">{n.message}</p>
                <span className="text-xs text-ink-subtle tabular-nums">
                  {formatRelativeTime(n.createdAt)}
                </span>
              </div>
              {!n.isRead && <span className="w-2 h-2 rounded-full bg-brand shrink-0" />}
            </button>
          ))
        )}
      </div>
    </div>
  );
}
