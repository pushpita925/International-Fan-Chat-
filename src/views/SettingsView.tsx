import { useEffect, useState } from 'react';
import { authFetch } from '../lib/firebase';
import { Avatar } from '../components/Avatar';
import { LANGUAGE_LABELS, type PublicUser, type SelfUser } from '../types';

export function SettingsView({
  currentUser,
  onUserUpdated,
  onSignOut,
  onToast,
}: {
  currentUser: SelfUser;
  onUserUpdated: (u: SelfUser) => void;
  onSignOut: () => void;
  onToast: (msg: string) => void;
}) {
  const [preferredLanguage, setPreferredLanguage] = useState(currentUser.preferredLanguage);
  const [countryCode, setCountryCode] = useState(currentUser.countryCode);
  const [autoTranslatePosts, setAutoTranslatePosts] = useState(currentUser.autoTranslatePosts);
  const [autoTranslateComments, setAutoTranslateComments] = useState(currentUser.autoTranslateComments);
  const [autoTranslateChat, setAutoTranslateChat] = useState(currentUser.autoTranslateChat);
  const [isPrivate, setIsPrivate] = useState(currentUser.isPrivate);
  const [dmPermission, setDmPermission] = useState(currentUser.dmPermission);
  const [allowQuotePosts, setAllowQuotePosts] = useState(currentUser.allowQuotePosts);
  const [hideSensitiveMedia, setHideSensitiveMedia] = useState(currentUser.hideSensitiveMedia);
  const [blockedUsers, setBlockedUsers] = useState<PublicUser[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    authFetch('/api/me/blocked')
      .then((r) => r.json())
      .then((d) => setBlockedUsers(d.blockedUsers ?? []))
      .catch(() => {});
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/me/settings', {
        method: 'PUT',
        body: JSON.stringify({
          preferredLanguage,
          countryCode,
          autoTranslatePosts,
          autoTranslateComments,
          autoTranslateChat,
          isPrivate,
          dmPermission,
          allowQuotePosts,
          hideSensitiveMedia,
        }),
      });
      const d = await res.json();
      if (res.ok) {
        onUserUpdated(d.user);
        onToast('Settings saved.');
      } else {
        onToast(d.error || 'Could not update settings.');
      }
    } finally {
      setSaving(false);
    }
  };

  const unblock = async (username: string) => {
    const res = await authFetch(`/api/profiles/${username}/block`, { method: 'POST' });
    if (res.ok) {
      setBlockedUsers((prev) => prev.filter((u) => u.username !== username));
      onToast(`Unblocked @${username}.`);
    }
  };

  const deactivate = async () => {
    const res = await authFetch('/api/me/deactivate', { method: 'POST' });
    if (res.ok) {
      onToast('Account deactivated.');
      onSignOut();
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-5 space-y-6">
      <h1 className="text-xl font-bold text-ink">Settings & privacy</h1>

      <form onSubmit={save} className="bg-surface border border-hairline rounded-2xl p-5 space-y-5">
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-ink">Language & region</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-ink-muted mb-1">Preferred Language</label>
              <select
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
                className="w-full border border-hairline rounded-xl px-3 py-2 text-sm bg-surface"
              >
                {Object.entries(LANGUAGE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-ink-muted mb-1">Pricing Region</label>
              <select
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="w-full border border-hairline rounded-xl px-3 py-2 text-sm bg-surface"
              >
                <option value="IN">India (INR ₹100)</option>
                <option value="US">United States (USD $1.99)</option>
                <option value="GB">United Kingdom (GBP £1.79)</option>
                <option value="EU">European Union (EUR €1.99)</option>
                <option value="JP">Japan (JPY ¥280)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 pt-1 text-sm text-ink-muted">
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={autoTranslatePosts}
                onChange={(e) => setAutoTranslatePosts(e.target.checked)}
                className="accent-brand"
              />
              Auto-display cached translations on posts
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={autoTranslateComments}
                onChange={(e) => setAutoTranslateComments(e.target.checked)}
                className="accent-brand"
              />
              Auto-display cached translations on comments
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={autoTranslateChat}
                onChange={(e) => setAutoTranslateChat(e.target.checked)}
                className="accent-brand"
              />
              Auto-display cached translations in chat
            </label>
          </div>
        </div>

        <div className="space-y-3 pt-4 border-t border-hairline">
          <h2 className="text-sm font-bold text-ink">Privacy & safety</h2>
          <div>
            <label className="block text-xs text-ink-muted mb-1">Who can direct message me</label>
            <select
              value={dmPermission}
              onChange={(e) => setDmPermission(e.target.value)}
              className="w-full border border-hairline rounded-xl px-3 py-2 text-sm bg-surface"
            >
              <option value="EVERYONE">Everyone (adults only)</option>
              <option value="MUTUALS_ONLY">Mutual followers only</option>
              <option value="NOBODY">Nobody</option>
            </select>
          </div>
          <div className="space-y-2 text-sm text-ink-muted">
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                className="accent-brand"
              />
              Private account (approve followers manually)
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={allowQuotePosts}
                onChange={(e) => setAllowQuotePosts(e.target.checked)}
                className="accent-brand"
              />
              Allow others to quote my posts
            </label>
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={hideSensitiveMedia}
                onChange={(e) => setHideSensitiveMedia(e.target.checked)}
                className="accent-brand"
              />
              Hide sensitive media in feeds
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-semibold disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Save preferences'}
        </button>
      </form>

      {/* Blocked Users */}
      <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-bold text-ink">Blocked users</h2>
        {blockedUsers.length === 0 ? (
          <p className="text-xs text-ink-subtle">You have not blocked anyone.</p>
        ) : (
          <div className="divide-y divide-hairline">
            {blockedUsers.map((u) => (
              <div key={u.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Avatar src={u.avatarUrl} name={u.displayName} size={32} />
                  <span className="text-sm font-medium text-ink">@{u.username}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void unblock(u.username)}
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Account Deactivation */}
      <div className="bg-surface border border-hairline rounded-2xl p-5 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-sm font-bold text-ink">Deactivate account</h2>
          <p className="text-xs text-ink-subtle">Hide your profile and sign out of this session.</p>
        </div>
        <button
          type="button"
          onClick={() => void deactivate()}
          className="px-4 py-2 rounded-xl border border-danger text-danger text-xs font-semibold hover:bg-rose-50"
        >
          Deactivate
        </button>
      </div>
    </div>
  );
}
