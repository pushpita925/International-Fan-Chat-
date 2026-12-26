import { useEffect, useState } from 'react';
import { CheckCircle2, Crown, ShieldCheck, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  formatMinorPrice,
  type BillingPlansResponse,
  type RegionalPricingConfig,
  type SelfUser,
} from '../types';

export function PremiumView({
  currentUser,
  onUserUpdated,
  onToast,
}: {
  currentUser: SelfUser;
  onUserUpdated: (u: SelfUser) => void;
  onToast: (msg: string) => void;
}) {
  const [data, setData] = useState<BillingPlansResponse | null>(null);
  const [selectedCountry, setSelectedCountry] = useState(currentUser.countryCode || 'IN');
  const [selectedMethod, setSelectedMethod] = useState('UPI_GPAY');
  const [parentEmail, setParentEmail] = useState(currentUser.parentEmail || '');
  const [otpInput, setOtpInput] = useState('');
  const [otpPreview, setOtpPreview] = useState<string | null>(null);

  const [sandboxSession, setSandboxSession] = useState<{
    subscriptionId: number;
    subscriptionRef: string;
    paymentRef: string;
    signature: string;
    displayPrice: string;
    methodLabel: string;
    merchantDisplayName: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await authFetch('/api/billing/plans');
    if (res.ok) {
      const d = (await res.json()) as BillingPlansResponse;
      setData(d);
      onUserUpdated(d.user);
      const region = d.pricingRegions.find((r) => r.countryCode === selectedCountry) ?? d.pricingRegions[0];
      if (region && !region.methods.some((m) => m.id === selectedMethod)) {
        setSelectedMethod(region.methods[0]?.id ?? 'UPI_GPAY');
      }
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const region: RegionalPricingConfig | undefined =
    data?.pricingRegions.find((r) => r.countryCode === selectedCountry) ??
    data?.pricingRegions[0];

  const handleRegionChange = (code: string) => {
    setSelectedCountry(code);
    const next = data?.pricingRegions.find((r) => r.countryCode === code);
    if (next?.methods[0]) setSelectedMethod(next.methods[0].id);
  };

  const isMinor =
    currentUser.ageTier === 'UNDER_13' ||
    currentUser.ageTier === 'TEEN_13_15' ||
    currentUser.ageTier === 'TEEN_16_17';
  const needsGuardianConsent = isMinor && currentUser.parentConsentStatus !== 'APPROVED';

  const requestConsent = async () => {
    const res = await authFetch('/api/billing/parental-consent', {
      method: 'POST',
      body: JSON.stringify({ step: 'request', parentEmail }),
    });
    const d = await res.json();
    if (res.ok) {
      setOtpPreview(d.testModeOtpPreview);
      onToast('Guardian OTP generated (sandbox preview shown below).');
    } else {
      onToast(d.error || 'Could not request approval.');
    }
  };

  const verifyConsent = async () => {
    const res = await authFetch('/api/billing/parental-consent', {
      method: 'POST',
      body: JSON.stringify({ step: 'verify', otp: otpInput }),
    });
    const d = await res.json();
    if (res.ok) {
      setOtpPreview(null);
      setOtpInput('');
      onToast('Guardian consent verified. Monthly spend cap enabled.');
      await load();
    } else {
      onToast(d.error || 'Invalid OTP code.');
    }
  };

  const startSandboxCheckout = async () => {
    if (!region) return;
    setBusy(true);
    try {
      const res = await authFetch('/api/billing/sandbox-create', {
        method: 'POST',
        body: JSON.stringify({ countryCode: region.countryCode, methodId: selectedMethod }),
      });
      const d = await res.json();
      if (!res.ok) {
        onToast(d.error || 'Could not open sandbox checkout.');
      } else {
        setSandboxSession({
          subscriptionId: d.subscriptionId,
          subscriptionRef: d.subscriptionRef,
          paymentRef: d.paymentRef,
          signature: d.signature,
          displayPrice: d.displayPrice,
          methodLabel: d.methodLabel,
          merchantDisplayName: d.merchantDisplayName || 'International Fan Chat',
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const completeSandbox = async (outcome: 'SUCCEEDED' | 'FAILED') => {
    if (!sandboxSession) return;
    setBusy(true);
    try {
      const res = await authFetch('/api/billing/sandbox-verify', {
        method: 'POST',
        body: JSON.stringify({
          subscriptionId: sandboxSession.subscriptionId,
          subscriptionRef: sandboxSession.subscriptionRef,
          paymentRef: sandboxSession.paymentRef,
          signature: sandboxSession.signature,
          outcome,
        }),
      });
      const d = await res.json();
      setSandboxSession(null);
      if (res.ok && d.success) {
        onToast('IFC Premium activated in Test Mode! Animated stickers unlocked.');
      } else {
        onToast(d.error || 'Sandbox payment declined.');
      }
      await load();
    } finally {
      setBusy(false);
    }
  };

  const cancelAutoRenew = async () => {
    const res = await authFetch('/api/billing/cancel', { method: 'POST' });
    if (res.ok) {
      onToast('Auto-renewal canceled. Access continues until period end.');
      await load();
    }
  };

  if (!data || !region) {
    return <div className="p-8 text-center text-sm text-ink-subtle">Loading membership plans…</div>;
  }

  const isOwner = Boolean(currentUser.isOwner || data.isOwner);

  return (
    <div className="max-w-4xl mx-auto px-4 py-5 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink flex items-center gap-2">
            <Crown className="w-5 h-5 text-brand" /> IFC Premium Membership
          </h1>
          <p className="text-xs text-ink-subtle mt-0.5">
            {isOwner
              ? 'Complimentary owner access is active permanently. Preview regional member pricing below.'
              : 'Sandbox / Test Mode only — no real money is charged and no card numbers or UPI PINs are stored.'}
          </p>
        </div>
        <select
          value={selectedCountry}
          onChange={(e) => handleRegionChange(e.target.value)}
          className="border border-hairline bg-surface rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:border-brand"
        >
          {data.pricingRegions.map((r) => (
            <option key={r.countryCode} value={r.countryCode}>
              {r.countryName} ({r.displayPrice}/mo)
            </option>
          ))}
        </select>
      </div>

      {/* App Owner Free Access Banner */}
      {isOwner && (
        <div className="bg-brand-soft border border-brand/30 rounded-2xl p-5 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-brand shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="text-sm font-bold text-ink">App Owner — Free Forever</div>
            <p className="text-xs text-ink-muted leading-relaxed">
              Your account ({currentUser.email}) has permanent, complimentary access to IFC Premium,
              all animated sticker packs, 5-minute video uploads, and Premium communities. Payments
              are completely disabled for the app owner.
            </p>
            <p className="text-xs text-ink-subtle leading-relaxed pt-1">
              Payee name shown to members: <strong className="text-ink">{data.merchantDisplayName || 'International Fan Chat'}</strong>.
              Your personal UPI ID is never sent to the browser. For live payments, connect a registered business merchant account (such as Razorpay, Cashfree, or PhonePe Business) so UPI apps display your brand name instead of your personal bank name.
            </p>
          </div>
        </div>
      )}

      {/* Active Subscription Banner */}
      {!isOwner && data.activeSubscription && (
        <div className="bg-brand-soft border border-hairline rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-ink">
              <CheckCircle2 className="w-4 h-4 text-brand" />
              Premium Active (Test Mode)
            </div>
            <p className="text-xs text-ink-muted tabular-nums">
              {formatMinorPrice(data.activeSubscription.currencyCode, data.activeSubscription.amountMinor)}/month
              · Renews {new Date(data.activeSubscription.currentPeriodEnd).toLocaleDateString()}
              {data.activeSubscription.cancelAtPeriodEnd ? ' · Auto-renewal off' : ''}
            </p>
          </div>
          {!data.activeSubscription.cancelAtPeriodEnd && (
            <button
              type="button"
              onClick={cancelAutoRenew}
              className="px-4 py-2 rounded-xl border border-hairline bg-surface text-xs font-semibold text-ink hover:bg-tint"
            >
              Cancel auto-renew
            </button>
          )}
        </div>
      )}

      {/* Guardian Consent Safeguard for Minor Accounts */}
      {!isOwner && needsGuardianConsent && (
        <div className="bg-surface border border-brand/40 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <ShieldCheck className="w-4 h-4 text-brand" /> Parental consent required
          </div>
          <p className="text-xs text-ink-muted">
            Younger fan accounts require guardian approval before any subscription can be enabled.
            Approved minor accounts include a default monthly spend cap.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              value={parentEmail}
              onChange={(e) => setParentEmail(e.target.value)}
              placeholder="Parent or guardian email"
              className="flex-1 border border-hairline rounded-xl px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={requestConsent}
              className="px-4 py-2 rounded-xl bg-brand text-white text-xs font-semibold whitespace-nowrap"
            >
              Send approval code
            </button>
          </div>
          {otpPreview && (
            <p className="text-xs text-brand font-mono">
              Test mode verification code: <strong>{otpPreview}</strong>
            </p>
          )}
          <div className="flex gap-2">
            <input
              type="text"
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value)}
              placeholder="Enter 6-digit code"
              className="flex-1 border border-hairline rounded-xl px-3 py-2 text-sm font-mono"
            />
            <button
              type="button"
              onClick={verifyConsent}
              className="px-4 py-2 rounded-xl border border-brand text-brand text-xs font-semibold"
            >
              Verify consent
            </button>
          </div>
        </div>
      )}

      {/* Plan Comparison */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-3">
          <div className="text-sm font-semibold text-ink-muted">Free Membership</div>
          <div className="text-3xl font-bold text-ink tabular-nums">
            {formatMinorPrice(region.currencyCode, 0)}
            <span className="text-sm font-normal text-ink-subtle">/mo</span>
          </div>
          <ul className="space-y-2 text-sm text-ink-muted pt-2 border-t border-hairline">
            <li>• Global feed, photos & 60s videos</li>
            <li>• Join large communities (up to 50,000)</li>
            <li>• Core translation & starter stickers</li>
            <li>• Full privacy, mute, block & report tools</li>
          </ul>
        </div>

        <div className="bg-surface border-2 border-brand rounded-2xl p-5 space-y-4">
          <div>
            <div className="text-sm font-semibold text-brand">IFC Premium</div>
            {isOwner ? (
              <>
                <div className="text-3xl font-bold text-ink tabular-nums mt-0.5">
                  Free
                  <span className="text-sm font-normal text-ink-subtle"> · owner</span>
                </div>
                <p className="text-xs text-ink-subtle mt-0.5 tabular-nums">
                  Regular member price: {region.displayPrice}/month ({region.taxNote})
                </p>
              </>
            ) : (
              <>
                <div className="text-3xl font-bold text-ink tabular-nums mt-0.5">
                  {region.displayPrice}
                  <span className="text-sm font-normal text-ink-subtle">/month</span>
                </div>
                <p className="text-xs text-ink-subtle mt-0.5">{region.taxNote}</p>
              </>
            )}
          </div>

          <ul className="space-y-1.5 text-sm text-ink-muted border-t border-hairline pt-3">
            <li>• Exclusive animated sticker packs</li>
            <li>• Extended 5-minute video uploads</li>
            <li>• PRO badge & Premium-only communities</li>
            <li>• Priority live-chat perks</li>
          </ul>

          {isOwner ? (
            <div className="space-y-2.5 pt-2 border-t border-hairline">
              <div className="text-xs font-semibold text-ink">
                Member payment options ({region.countryName})
              </div>
              <ul className="space-y-1 text-xs text-ink-subtle">
                {region.methods.map((m) => (
                  <li key={m.id}>
                    • <span className="text-ink-muted font-medium">{m.label}</span> — {m.note}
                  </li>
                ))}
              </ul>
              <div className="w-full py-3 px-4 rounded-xl bg-brand-soft text-brand text-sm font-semibold text-center mt-2">
                Payments disabled for App Owner — Free forever
              </div>
            </div>
          ) : (
            <>
              {/* Regional Payment Method Selector */}
              <div className="space-y-2 pt-2 border-t border-hairline">
                <div className="text-xs font-semibold text-ink">
                  Select payment method ({region.providerLabel})
                </div>
                <div className="space-y-1.5">
                  {region.methods.map((m) => (
                    <label
                      key={m.id}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer text-xs ${
                        selectedMethod === m.id
                          ? 'border-brand bg-brand-soft/60'
                          : 'border-hairline hover:bg-tint'
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={selectedMethod === m.id}
                        onChange={() => setSelectedMethod(m.id)}
                        className="mt-0.5 accent-brand"
                      />
                      <div>
                        <div className="font-semibold text-ink">{m.label}</div>
                        <div className="text-ink-subtle">{m.note}</div>
                      </div>
                    </label>
                  ))}
                </div>
                <p className="text-[11px] text-ink-subtle">
                  UPI AutoPay and international payment methods are shown in sandbox mode and depend on provider approval in production.
                </p>
              </div>

              <button
                type="button"
                disabled={busy || needsGuardianConsent}
                onClick={startSandboxCheckout}
                className="w-full py-3 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-semibold disabled:opacity-50"
              >
                {currentUser.isPremium
                  ? `Test Renewal (${region.displayPrice}/mo)`
                  : `Continue to Sandbox Checkout (${region.displayPrice})`}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Billing History (hidden for app owner) */}
      {!isOwner && (
      <div className="bg-surface border border-hairline rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-hairline text-sm font-semibold text-ink">
          Payment history (Test Mode)
        </div>
        {data.transactions.length === 0 ? (
          <p className="p-5 text-xs text-ink-subtle">No test transactions recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-ink-subtle border-b border-hairline bg-canvas">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Date</th>
                  <th className="px-5 py-2.5 font-medium">Method</th>
                  <th className="px-5 py-2.5 font-medium">Status</th>
                  <th className="px-5 py-2.5 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {data.transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="px-5 py-3 text-xs text-ink-muted tabular-nums">
                      {new Date(tx.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3 text-xs text-ink">{tx.paymentMethodLabel}</td>
                    <td className="px-5 py-3 text-xs font-semibold">
                      <span className={tx.status === 'CAPTURED' ? 'text-success' : 'text-danger'}>
                        {tx.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs font-mono text-right tabular-nums text-ink">
                      {formatMinorPrice(tx.currencyCode, tx.amountMinor)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {/* Sandbox Checkout Simulator Modal */}
      {!isOwner && sandboxSession && (
        <div className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4">
          <div className="bg-surface border border-hairline rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-ink">Sandbox Checkout Simulator</h3>
              <button type="button" onClick={() => setSandboxSession(null)} className="p-1 text-ink-subtle">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-canvas border border-hairline rounded-xl p-4 space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-ink-subtle">Payable to</span>
                <span className="font-semibold text-ink">{sandboxSession.merchantDisplayName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-subtle">Plan</span>
                <span className="font-semibold text-ink">IFC Premium Monthly</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-subtle">Amount</span>
                <span className="font-bold text-brand tabular-nums">{sandboxSession.displayPrice}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-subtle">Method</span>
                <span className="text-ink text-xs font-medium">{sandboxSession.methodLabel}</span>
              </div>
            </div>
            <p className="text-xs text-ink-subtle">
              This is a server-signed sandbox test. Choose an outcome to verify subscription activation or failure handling.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void completeSandbox('FAILED')}
                className="py-2.5 rounded-xl border border-danger text-danger text-sm font-semibold hover:bg-rose-50"
              >
                Simulate Decline
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void completeSandbox('SUCCEEDED')}
                className="py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-semibold"
              >
                Authorize Success
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
