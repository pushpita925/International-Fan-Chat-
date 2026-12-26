import { useState } from 'react';
import { Globe, MessageCircle, ShieldCheck, Smile, Users } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { LANGUAGE_LABELS, type SelfUser } from '../types';

const HERO_IMG = '/src/assets/images/hero_concert_lavender_1798266679261.jpg';
const SEOUL_IMG = '/src/assets/images/post_seoul_stage_1798266679455.jpg';

export function WelcomeView({
  onSignIn,
  signingIn,
  error,
}: {
  onSignIn: () => void;
  signingIn: boolean;
  error: string | null;
}) {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Clean Top Bar */}
      <header className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-brand text-white inline-flex items-center justify-center">
            <Globe className="w-5 h-5" />
          </span>
          <span className="font-bold text-base tracking-tight text-ink">International Fan Chat</span>
        </div>
        <button
          type="button"
          onClick={onSignIn}
          disabled={signingIn}
          className="px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-semibold whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          {signingIn ? 'Signing in…' : 'Sign in with Google'}
        </button>
      </header>

      {/* Hero Section */}
      <section className="max-w-6xl mx-auto px-5 pt-8 pb-16 grid lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 space-y-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-brand">
            Global Fandom Network
          </p>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-ink leading-[1.1]">
            One fan feed. Every language. Live together.
          </h1>
          <p className="text-base sm:text-lg text-ink-muted leading-relaxed max-w-xl">
            Share concert photos, join communities up to 50,000 members, chat in real time with
            animated stickers, and read every post in your preferred language.
          </p>

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="px-6 py-3.5 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-semibold whitespace-nowrap disabled:opacity-60"
            >
              {signingIn ? 'Connecting…' : 'Continue with Google'}
            </button>
            <div className="px-4 py-3.5 text-sm text-ink-muted tabular-nums">
              Premium from ₹100/mo · $1.99/mo <span className="text-ink-subtle">(Sandbox)</span>
            </div>
          </div>

          {error && <p className="text-sm text-danger font-medium">{error}</p>}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-hairline text-sm">
            {[
              { icon: Globe, label: 'Auto translation' },
              { icon: Users, label: '50k communities' },
              { icon: MessageCircle, label: 'Live group chat' },
              { icon: ShieldCheck, label: 'Youth safeguards' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.label} className="flex items-center gap-2 text-ink-muted">
                  <Icon className="w-4 h-4 text-brand shrink-0" />
                  <span className="text-xs font-medium">{item.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-3xl overflow-hidden border border-hairline bg-surface shadow-sm">
            <img
              src={HERO_IMG}
              alt="Fans celebrating together under lavender concert lights"
              className="w-full aspect-[16/10] object-cover"
            />
            <div className="p-4 flex items-center gap-3.5">
              <img
                src={SEOUL_IMG}
                alt="Seoul rehearsal stage frame"
                className="w-14 h-14 rounded-xl object-cover border border-hairline shrink-0"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-brand flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5" /> Translated from Korean · Instant toggle
                </div>
                <p className="text-sm text-ink mt-0.5 line-clamp-2">
                  “Today&apos;s Seoul concert rehearsal was unforgettable! Sharing this moment with
                  fans everywhere.”
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="bg-surface border border-hairline rounded-2xl py-3.5 px-3">
              <div className="text-lg font-bold text-ink tabular-nums">50,000</div>
              <div className="text-xs text-ink-subtle">Members / group</div>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl py-3.5 px-3">
              <div className="text-lg font-bold text-ink tabular-nums">10+</div>
              <div className="text-xs text-ink-subtle">Languages cached</div>
            </div>
            <div className="bg-surface border border-hairline rounded-2xl py-3.5 px-3 flex flex-col items-center">
              <Smile className="w-5 h-5 text-brand" />
              <div className="text-xs text-ink-subtle mt-0.5">Animated stickers</div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export function OnboardingModal({
  user,
  onComplete,
}: {
  user: SelfUser;
  onComplete: (u: SelfUser) => void;
}) {
  const [username, setUsername] = useState(user.username);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [dateOfBirth, setDateOfBirth] = useState('2000-01-01');
  const [countryCode, setCountryCode] = useState(user.countryCode || 'IN');
  const [preferredLanguage, setPreferredLanguage] = useState(user.preferredLanguage || 'en');
  const [parentEmail, setParentEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dobDate = new Date(dateOfBirth);
  const ageYears = Number.isNaN(dobDate.getTime())
    ? 20
    : new Date().getFullYear() - dobDate.getFullYear();
  const isLikelyMinor = ageYears < 18;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await authFetch('/api/me/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          username: username.trim().toLowerCase(),
          displayName: displayName.trim(),
          dateOfBirth,
          countryCode,
          preferredLanguage,
          parentEmail: parentEmail.trim(),
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'Could not save profile setup.');
      } else {
        onComplete(d.user);
      }
    } catch {
      setError('Network error while saving setup.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4">
      <form
        onSubmit={submit}
        className="bg-surface border border-hairline rounded-3xl w-full max-w-md p-6 space-y-4 max-h-[92vh] overflow-y-auto"
      >
        <div>
          <h2 className="text-xl font-bold text-ink">Set up your fan profile</h2>
          <p className="text-sm text-ink-muted mt-1">
            Pick your handle, preferred language, and region for local pricing and youth safety.
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">Display Name</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full border border-hairline rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">Username</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
              className="w-full border border-hairline rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">Date of Birth</label>
            <input
              type="date"
              required
              value={dateOfBirth}
              onChange={(e) => setDateOfBirth(e.target.value)}
              className="w-full border border-hairline rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
            />
            {isLikelyMinor && (
              <p className="text-xs text-brand mt-1">
                Accounts under 18 start private with mutual-only messages and guardian purchase approval.
              </p>
            )}
          </div>
          {isLikelyMinor && (
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">
                Parent / Guardian Email (Optional now, required before Premium)
              </label>
              <input
                type="email"
                value={parentEmail}
                onChange={(e) => setParentEmail(e.target.value)}
                placeholder="parent@example.com"
                className="w-full border border-hairline rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-brand"
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Region</label>
              <select
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="w-full border border-hairline rounded-xl px-3 py-2.5 text-sm bg-surface focus:outline-none focus:border-brand"
              >
                <option value="IN">India (₹100)</option>
                <option value="US">United States ($1.99)</option>
                <option value="GB">United Kingdom (£1.79)</option>
                <option value="EU">Europe (€1.99)</option>
                <option value="JP">Japan (¥280)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Language</label>
              <select
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value)}
                className="w-full border border-hairline rounded-xl px-3 py-2.5 text-sm bg-surface focus:outline-none focus:border-brand"
              >
                {Object.entries(LANGUAGE_LABELS).map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {error && <p className="text-sm text-danger">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 rounded-xl bg-brand hover:bg-brand-hover text-white font-semibold text-sm disabled:opacity-60"
        >
          {saving ? 'Saving…' : 'Enter International Fan Chat'}
        </button>
      </form>
    </div>
  );
}
