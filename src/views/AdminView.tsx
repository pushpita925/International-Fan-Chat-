import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { CommunitySummary, PublicUser } from '../types';

interface AdminOverview {
  stats: {
    totalUsers: number;
    totalPosts: number;
    totalCommunities: number;
    premiumUsers: number;
    openReports: number;
  };
  reports: Array<{
    id: number;
    targetType: string;
    targetId: number;
    reason: string;
    details: string;
    riskLevel: string;
    status: string;
    previewText: string;
    reporter: PublicUser | null;
    reportedUser: PublicUser | null;
    createdAt: string;
  }>;
  communities: CommunitySummary[];
  users: PublicUser[];
}

export function AdminView({ onToast }: { onToast: (msg: string) => void }) {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [search, setSearch] = useState('');

  const load = async (q = search) => {
    const res = await authFetch(`/api/admin/overview?q=${encodeURIComponent(q)}`);
    if (res.ok) {
      setData(await res.json());
    } else {
      onToast('Admin access required.');
    }
  };

  useEffect(() => {
    void load('');
  }, []);

  const resolveReport = async (id: number, action: 'DISMISS' | 'REMOVE_CONTENT' | 'BAN_USER') => {
    const res = await authFetch(`/api/admin/reports/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    if (res.ok) {
      onToast('Report updated.');
      await load();
    }
  };

  const toggleFreeze = async (id: number) => {
    const res = await authFetch(`/api/admin/communities/${id}/toggle-freeze`, { method: 'POST' });
    if (res.ok) {
      onToast('Community status updated.');
      await load();
    }
  };

  const setUserStatus = async (id: number, status: 'ACTIVE' | 'SUSPENDED' | 'BANNED') => {
    const res = await authFetch(`/api/admin/users/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      onToast(`Account marked ${status.toLowerCase()}.`);
      await load();
    }
  };

  if (!data) {
    return <div className="p-8 text-center text-sm text-ink-subtle">Loading moderation tools…</div>;
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-5 space-y-6">
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-brand" />
        <h1 className="text-xl font-bold text-ink">Admin & safety dashboard</h1>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Users', value: data.stats.totalUsers },
          { label: 'Posts', value: data.stats.totalPosts },
          { label: 'Communities', value: data.stats.totalCommunities },
          { label: 'Premium', value: data.stats.premiumUsers },
          { label: 'Open reports', value: data.stats.openReports },
        ].map((k) => (
          <div key={k.label} className="bg-surface border border-hairline rounded-2xl p-4">
            <div className="text-xs text-ink-subtle">{k.label}</div>
            <div className="text-2xl font-bold text-ink tabular-nums mt-0.5">{k.value}</div>
          </div>
        ))}
      </div>

      {/* Moderation Queue */}
      <div className="bg-surface border border-hairline rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-hairline font-bold text-sm text-ink">
          Moderation queue
        </div>
        {data.reports.length === 0 ? (
          <p className="p-5 text-xs text-ink-subtle">No reports in queue.</p>
        ) : (
          <div className="divide-y divide-hairline">
            {data.reports.map((r) => (
              <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="text-xs text-ink-subtle">
                    <span className="font-semibold text-ink">{r.reason}</span> · {r.targetType} #{r.targetId} ·{' '}
                    <span className={r.status === 'OPEN' ? 'text-danger font-semibold' : ''}>{r.status}</span>
                  </div>
                  <p className="text-sm text-ink bg-canvas border border-hairline rounded-xl px-3 py-2 break-words">
                    {r.previewText}
                  </p>
                  <div className="text-[11px] text-ink-subtle">
                    Reported by @{r.reporter?.username ?? 'member'}
                    {r.reportedUser ? ` against @${r.reportedUser.username}` : ''}
                  </div>
                </div>
                {r.status === 'OPEN' && (
                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => void resolveReport(r.id, 'DISMISS')}
                      className="px-3 py-1.5 rounded-lg border border-hairline text-xs text-ink-muted hover:bg-tint"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      onClick={() => void resolveReport(r.id, 'REMOVE_CONTENT')}
                      className="px-3 py-1.5 rounded-lg bg-brand text-white text-xs font-semibold"
                    >
                      Remove content
                    </button>
                    {r.reportedUser && (
                      <button
                        type="button"
                        onClick={() => void resolveReport(r.id, 'BAN_USER')}
                        className="px-3 py-1.5 rounded-lg bg-danger text-white text-xs font-semibold"
                      >
                        Ban user
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Users & Communities */}
      <div className="grid lg:grid-cols-2 gap-5">
        <div className="bg-surface border border-hairline rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-2">
            <span className="font-bold text-sm text-ink">Users</span>
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                void load(e.target.value);
              }}
              placeholder="Search username…"
              className="border border-hairline rounded-lg px-2.5 py-1 text-xs"
            />
          </div>
          <div className="divide-y divide-hairline max-h-80 overflow-y-auto">
            {data.users.map((u) => (
              <div key={u.id} className="px-4 py-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">@{u.username}</div>
                  <div className="text-[11px] text-ink-subtle">
                    {u.accountStatus} · {u.ageTier}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void setUserStatus(u.id, u.accountStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE')
                  }
                  className="text-xs font-semibold text-brand hover:underline shrink-0"
                >
                  {u.accountStatus === 'ACTIVE' ? 'Suspend' : 'Restore'}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-surface border border-hairline rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-hairline font-bold text-sm text-ink">
            Communities
          </div>
          <div className="divide-y divide-hairline max-h-80 overflow-y-auto">
            {data.communities.map((c) => (
              <div key={c.id} className="px-4 py-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">{c.name}</div>
                  <div className="text-[11px] text-ink-subtle tabular-nums">
                    {c.memberCount.toLocaleString()} members · {c.isFrozen ? 'Frozen' : 'Active'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void toggleFreeze(c.id)}
                  className={`text-xs font-semibold shrink-0 ${
                    c.isFrozen ? 'text-success' : 'text-danger'
                  }`}
                >
                  {c.isFrozen ? 'Unfreeze' : 'Freeze'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
