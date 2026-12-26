import { useEffect, useState } from 'react';
import { Lock, Plus, Users, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  LANGUAGE_LABELS,
  type AppRoute,
  type CommunitySummary,
  type SelfUser,
} from '../types';

export function CommunitiesView({
  currentUser,
  onNavigate,
  onToast,
}: {
  currentUser: SelfUser;
  onNavigate: (r: AppRoute) => void;
  onToast: (msg: string) => void;
}) {
  const [communities, setCommunities] = useState<CommunitySummary[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'PRIVATE' | 'PREMIUM_ONLY'>('PUBLIC');
  const [slowModeSeconds, setSlowModeSeconds] = useState(0);
  const [primaryLanguage, setPrimaryLanguage] = useState(currentUser.preferredLanguage || 'en');
  const [joinApprovalRequired, setJoinApprovalRequired] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    const res = await authFetch('/api/communities');
    if (res.ok) {
      const d = await res.json();
      setCommunities(d.communities ?? []);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await authFetch('/api/communities', {
        method: 'POST',
        body: JSON.stringify({
          name,
          description,
          visibility,
          slowModeSeconds,
          primaryLanguage,
          joinApprovalRequired,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        onToast(d.error || 'Could not create community.');
      } else {
        setCreateOpen(false);
        setName('');
        setDescription('');
        onToast('Community created.');
        onNavigate({ view: 'community', slug: d.community.slug });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-5 space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-ink">Communities</h1>
          <p className="text-xs text-ink-subtle">Large fan hubs supporting up to 50,000 members each</p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" /> Create Community
        </button>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        {communities.map((c) => {
          const pct = Math.min(100, (c.memberCount / c.maxMembers) * 100);
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onNavigate({ view: 'community', slug: c.slug })}
              className="text-left bg-surface border border-hairline rounded-2xl overflow-hidden hover:border-brand/40 transition-colors flex flex-col"
            >
              <div className="h-32 w-full bg-tint overflow-hidden">
                {c.bannerUrl && (
                  <img
                    src={c.bannerUrl}
                    alt={c.name}
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="p-4 flex-1 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-bold text-base text-ink truncate">{c.name}</h2>
                  {c.visibility !== 'PUBLIC' && (
                    <Lock className="w-4 h-4 text-brand shrink-0" />
                  )}
                </div>
                <p className="text-sm text-ink-muted line-clamp-2 flex-1">{c.description}</p>
                <div className="pt-2 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-ink-subtle tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-brand" />
                      {c.memberCount.toLocaleString()} / {c.maxMembers.toLocaleString()}
                    </span>
                    <span>
                      {LANGUAGE_LABELS[c.primaryLanguage] ?? c.primaryLanguage.toUpperCase()}
                      {c.viewerMembership?.isApproved ? ' · Joined' : ''}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-tint overflow-hidden">
                    <div
                      className="h-full bg-brand rounded-full"
                      style={{ width: `${Math.max(2, pct)}%` }}
                    />
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreate}
            className="bg-surface border border-hairline rounded-2xl w-full max-w-md p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-ink">Create community</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-ink-subtle hover:text-ink"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Name</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Global Synthwave Fans"
                  className="w-full border border-hairline rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-brand"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Description</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full border border-hairline rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-brand resize-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Access</label>
                  <select
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as 'PUBLIC' | 'PRIVATE' | 'PREMIUM_ONLY')}
                    className="w-full border border-hairline rounded-xl px-3 py-2 text-sm bg-surface"
                  >
                    <option value="PUBLIC">Public</option>
                    <option value="PRIVATE">Private</option>
                    <option value="PREMIUM_ONLY">Premium only</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-ink-muted mb-1">Slow Mode (sec)</label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={slowModeSeconds}
                    onChange={(e) => setSlowModeSeconds(Number(e.target.value))}
                    className="w-full border border-hairline rounded-xl px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink-muted mb-1">Primary Language</label>
                <select
                  value={primaryLanguage}
                  onChange={(e) => setPrimaryLanguage(e.target.value)}
                  className="w-full border border-hairline rounded-xl px-3 py-2 text-sm bg-surface"
                >
                  {Object.entries(LANGUAGE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-ink-muted">
                <input
                  type="checkbox"
                  checked={joinApprovalRequired}
                  onChange={(e) => setJoinApprovalRequired(e.target.checked)}
                  className="accent-brand"
                />
                Require moderator approval for new members
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 rounded-xl text-sm text-ink-muted hover:bg-tint"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-semibold disabled:opacity-60"
              >
                {submitting ? 'Creating…' : 'Create'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
