import crypto from 'node:crypto';
import { and, eq, inArray, lt } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { subscriptions, users } from '../db/schema.ts';
import { isOwnerEmail } from '../lib/owner.ts';

export interface RegionalPricingConfig {
  countryCode: string;
  countryName: string;
  currencyCode: string;
  amountMinor: number;
  displayPrice: string;
  taxNote: string;
  providerLabel: string;
  methods: Array<{ id: string; label: string; group: 'UPI' | 'CARD' | 'LOCAL'; note: string }>;
}

export const REGIONAL_PRICING: Record<string, RegionalPricingConfig> = {
  IN: {
    countryCode: 'IN',
    countryName: 'India',
    currencyCode: 'INR',
    amountMinor: 10000,
    displayPrice: '₹100',
    taxNote: 'Inclusive of applicable GST',
    providerLabel: 'Razorpay Sandbox (UPI AutoPay & Cards)',
    methods: [
      { id: 'UPI_GPAY', label: 'Google Pay (UPI)', group: 'UPI', note: 'UPI Intent / AutoPay eMandate' },
      { id: 'UPI_PHONEPE', label: 'PhonePe (UPI)', group: 'UPI', note: 'UPI Intent / AutoPay eMandate' },
      { id: 'UPI_PAYTM', label: 'Paytm (UPI)', group: 'UPI', note: 'UPI Intent / AutoPay eMandate' },
      { id: 'UPI_BHIM', label: 'BHIM (UPI)', group: 'UPI', note: 'UPI Intent / AutoPay eMandate' },
      { id: 'IN_CARD', label: 'Indian Debit / Credit Card', group: 'CARD', note: 'RuPay, Visa, Mastercard' },
    ],
  },
  US: {
    countryCode: 'US',
    countryName: 'United States',
    currencyCode: 'USD',
    amountMinor: 199,
    displayPrice: '$1.99',
    taxNote: 'Plus applicable state sales tax',
    providerLabel: 'International Sandbox Checkout',
    methods: [
      { id: 'INTL_DEBIT', label: 'International Debit Card', group: 'CARD', note: 'Visa, Mastercard' },
      { id: 'INTL_CREDIT', label: 'International Credit Card', group: 'CARD', note: 'Visa, Mastercard, Amex' },
      { id: 'LOCAL_WALLET', label: 'Supported Local Wallet', group: 'LOCAL', note: 'Subject to provider availability' },
    ],
  },
  GB: {
    countryCode: 'GB',
    countryName: 'United Kingdom',
    currencyCode: 'GBP',
    amountMinor: 179,
    displayPrice: '£1.79',
    taxNote: 'Includes UK VAT where applicable',
    providerLabel: 'International Sandbox Checkout',
    methods: [
      { id: 'INTL_DEBIT', label: 'International Debit Card', group: 'CARD', note: 'Visa, Mastercard' },
      { id: 'INTL_CREDIT', label: 'International Credit Card', group: 'CARD', note: 'Visa, Mastercard' },
      { id: 'LOCAL_WALLET', label: 'Supported Local Payment', group: 'LOCAL', note: 'Subject to provider availability' },
    ],
  },
  EU: {
    countryCode: 'EU',
    countryName: 'European Union',
    currencyCode: 'EUR',
    amountMinor: 199,
    displayPrice: '€1.99',
    taxNote: 'Includes EU VAT where applicable',
    providerLabel: 'International Sandbox Checkout',
    methods: [
      { id: 'INTL_DEBIT', label: 'International Debit Card', group: 'CARD', note: 'Visa, Mastercard' },
      { id: 'INTL_CREDIT', label: 'International Credit Card', group: 'CARD', note: 'Visa, Mastercard' },
      { id: 'LOCAL_WALLET', label: 'SEPA / Local Wallet', group: 'LOCAL', note: 'Subject to provider availability' },
    ],
  },
  JP: {
    countryCode: 'JP',
    countryName: 'Japan',
    currencyCode: 'JPY',
    amountMinor: 280,
    displayPrice: '¥280',
    taxNote: 'Includes consumption tax',
    providerLabel: 'International Sandbox Checkout',
    methods: [
      { id: 'INTL_DEBIT', label: 'International Debit Card', group: 'CARD', note: 'Visa, Mastercard, JCB' },
      { id: 'INTL_CREDIT', label: 'International Credit Card', group: 'CARD', note: 'Visa, Mastercard, JCB' },
      { id: 'LOCAL_WALLET', label: 'Supported Local Method', group: 'LOCAL', note: 'Subject to provider availability' },
    ],
  },
};

export function getRegionalPricing(countryCode: string): RegionalPricingConfig {
  return REGIONAL_PRICING[countryCode] ?? REGIONAL_PRICING.US;
}

// Public-facing payee brand name shown to members (never exposes personal UPI ID or name)
export function getMerchantDisplayName(): string {
  const configured = process.env['MERCHANT_DISPLAY_NAME']?.trim();
  return configured && configured.length > 0 ? configured : 'International Fan Chat';
}

// Server-only helper — never serialize this return value directly to API responses
export function getPrivateSettlementConfigured(): boolean {
  return Boolean(process.env['MERCHANT_UPI_ID']?.trim());
}

const RUNTIME_SANDBOX_SECRET = crypto.randomBytes(32).toString('hex');

function getSandboxSecret(): string {
  return process.env['SANDBOX_WEBHOOK_SECRET'] || RUNTIME_SANDBOX_SECRET;
}

export function signSandboxEvent(paymentId: string, subscriptionRef: string): string {
  return crypto
    .createHmac('sha256', getSandboxSecret())
    .update(`${paymentId}|${subscriptionRef}`)
    .digest('hex');
}

export function verifySandboxSignature(
  paymentId: string,
  subscriptionRef: string,
  signature: string
): boolean {
  const expected = signSandboxEvent(paymentId, subscriptionRef);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(signature, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function syncExpiredSubscriptionsForUser(userId: number): Promise<void> {
  const now = new Date();
  const expired = await db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, userId),
        inArray(subscriptions.status, ['ACTIVE', 'CANCELED']),
        lt(subscriptions.currentPeriodEnd, now)
      )
    );

  if (expired.length === 0) return;

  await db
    .update(subscriptions)
    .set({ status: 'EXPIRED', updatedAt: now })
    .where(
      inArray(
        subscriptions.id,
        expired.map((s) => s.id)
      )
    );

  const activeRemaining = await db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.status, 'ACTIVE')))
    .limit(1);

  if (activeRemaining.length === 0) {
    const [targetUser] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!isOwnerEmail(targetUser?.email)) {
      await db
        .update(users)
        .set({ isPremium: false, updatedAt: now })
        .where(eq(users.id, userId));
    }
  }
}

export function formatMethodLabel(methodId: string): string {
  const labels: Record<string, string> = {
    UPI_GPAY: 'Google Pay (UPI Sandbox)',
    UPI_PHONEPE: 'PhonePe (UPI Sandbox)',
    UPI_PAYTM: 'Paytm (UPI Sandbox)',
    UPI_BHIM: 'BHIM (UPI Sandbox)',
    IN_CARD: 'Card (Sandbox)',
    INTL_DEBIT: 'International Debit Card (Sandbox)',
    INTL_CREDIT: 'International Credit Card (Sandbox)',
    LOCAL_WALLET: 'Local Payment Method (Sandbox)',
  };
  return labels[methodId] ?? 'Sandbox Payment';
}
