export interface MediaAttachment {
  mediaType: 'IMAGE' | 'VIDEO' | 'GIF';
  url: string;
  altText?: string;
  durationSeconds?: number;
}

export interface StickerDef {
  code: string;
  label: string;
  variant:
    | 'heart'
    | 'star'
    | 'wave'
    | 'note'
    | 'crown'
    | 'spark'
    | 'mic'
    | 'confetti'
    | 'globe'
    | 'ticket';
  color: string;
  accent: string;
}

export interface StickerPack {
  id: number;
  slug: string;
  title: string;
  description: string;
  accessType: 'FREE' | 'PREMIUM_ONLY';
  isAnimated: boolean;
  sortOrder: number;
  stickersJson: StickerDef[];
  isUnlocked: boolean;
}

export interface PublicUser {
  id: number;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  websiteUrl: string | null;
  isPrivate: boolean;
  isVerified: boolean;
  isPremium: boolean;
  isAdmin: boolean;
  ageTier: string;
  countryCode: string;
  preferredLanguage: string;
  dmPermission: string;
  allowQuotePosts: boolean;
  accountStatus: string;
  followerCount: number;
  followingCount: number;
  postCount: number;
  createdAt: string;
}

export interface SelfUser extends PublicUser {
  email: string;
  currencyCode: string;
  autoTranslatePosts: boolean;
  autoTranslateComments: boolean;
  autoTranslateChat: boolean;
  hideSensitiveMedia: boolean;
  showOnlineStatus: boolean;
  pushNotifications: boolean;
  parentEmail: string | null;
  parentConsentStatus: string;
  spendingEnabled: boolean;
  monthlySpendCapInr: number | null;
  onboardingComplete: boolean;
  isOwner?: boolean;
}

export interface TranslationData {
  originalText: string;
  translatedText: string;
  sourceLanguage: string;
  targetLanguage: string;
  isTranslated: boolean;
}

export interface PostItem {
  id: number;
  authorId: number;
  communityId: number | null;
  postType: 'ORIGINAL' | 'REPOST' | 'QUOTE';
  visibility: string;
  repostOfId: number | null;
  caption: string;
  originalLanguage: string;
  mediaJson: MediaAttachment[];
  hashtagsJson: string[];
  isNsfw: boolean;
  isPinned: boolean;
  commentsDisabled: boolean;
  likeCount: number;
  commentCount: number;
  repostCount: number;
  quoteCount: number;
  shareCount: number;
  createdAt: string;
  author: PublicUser | null;
  community: { id: number; slug: string; name: string; visibility: string } | null;
  viewerHasLiked: boolean;
  viewerHasBookmarked: boolean;
  translation: TranslationData | null;
  quotedPost: {
    id: number;
    postType: string;
    caption: string;
    originalLanguage: string;
    mediaJson: MediaAttachment[];
    createdAt: string;
    author: PublicUser | null;
    translation: TranslationData | null;
  } | null;
}

export interface CommentItem {
  id: number;
  postId: number;
  authorId: number;
  parentCommentId: number | null;
  content: string;
  originalLanguage: string;
  likeCount: number;
  createdAt: string;
  author: PublicUser | null;
  viewerHasLiked: boolean;
  translation: TranslationData | null;
}

export interface StoryItem {
  postId: number;
  author: PublicUser;
  media: MediaAttachment;
  caption: string;
  createdAt: string;
}

export interface CommunitySummary {
  id: number;
  slug: string;
  name: string;
  description: string;
  rules: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  ownerId: number;
  visibility: 'PUBLIC' | 'PRIVATE' | 'PREMIUM_ONLY';
  joinApprovalRequired: boolean;
  minAgeTier: string;
  isNsfw: boolean;
  maxMembers: number;
  memberCount: number;
  slowModeSeconds: number;
  primaryLanguage: string;
  isFrozen: boolean;
  createdAt: string;
  viewerMembership?: {
    role: string;
    isApproved: boolean;
    mutedUntil: string | null;
    bannedAt: string | null;
  } | null;
}

export interface CommunityMemberRow {
  user: PublicUser;
  role: string;
  isApproved: boolean;
  mutedUntil: string | null;
  bannedAt: string | null;
  joinedAt: string;
}

export interface CommunityInvite {
  id: number;
  code: string;
  maxUses: number | null;
  useCount: number;
  expiresAt: string | null;
}

export interface ChatMessage {
  id: number;
  conversationId: number;
  senderId: number;
  messageType: 'TEXT' | 'STICKER' | 'MEDIA' | 'SYSTEM';
  body: string;
  originalLanguage: string;
  stickerCode: string | null;
  attachmentUrl: string | null;
  attachmentType: string | null;
  createdAt: string;
  sender: PublicUser | null;
  translation: TranslationData | null;
}

export interface ConversationItem {
  id: number;
  type: 'DIRECT' | 'GROUP' | 'COMMUNITY_CHAT';
  title: string | null;
  communityId: number | null;
  lastMessageAt: string | null;
  participants: PublicUser[];
  lastMessage: {
    id: number;
    body: string;
    messageType: string;
    stickerCode: string | null;
    createdAt: string;
  } | null;
}

export interface NotificationItem {
  id: number;
  type: string;
  entityType: string | null;
  entityId: number | null;
  message: string;
  isRead: boolean;
  createdAt: string;
  actor: PublicUser | null;
}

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

export interface BillingPlansResponse {
  isTestMode: boolean;
  isOwner?: boolean;
  merchantDisplayName?: string;
  user: SelfUser;
  pricingRegions: RegionalPricingConfig[];
  activeSubscription: {
    id: number;
    status: string;
    countryCode: string;
    currencyCode: string;
    amountMinor: number;
    preferredMethod: string;
    currentPeriodEnd: string;
    cancelAtPeriodEnd: boolean;
    isTestMode: boolean;
  } | null;
  transactions: Array<{
    id: number;
    providerPaymentId: string;
    currencyCode: string;
    amountMinor: number;
    status: string;
    paymentMethodLabel: string;
    failureReason: string | null;
    isTestMode: boolean;
    createdAt: string;
  }>;
}

export type AppRoute =
  | { view: 'feed' }
  | { view: 'explore' }
  | { view: 'communities' }
  | { view: 'community'; slug: string }
  | { view: 'messages'; convId?: number }
  | { view: 'create'; communityId?: number }
  | { view: 'profile'; username: string }
  | { view: 'stickers' }
  | { view: 'notifications' }
  | { view: 'premium' }
  | { view: 'settings' }
  | { view: 'admin' }
  | { view: 'post'; postId: number }
  | { view: 'saved' };

export const LANGUAGE_LABELS: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  ko: 'Korean',
  ja: 'Japanese',
  es: 'Spanish',
  fr: 'French',
  pt: 'Portuguese',
  de: 'German',
  ar: 'Arabic',
  id: 'Indonesian',
};

export function formatRelativeTime(dateInput: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(dateInput).getTime()) / 1000));
  if (diffSec < 60) return 'now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d`;
  return new Date(dateInput).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatMinorPrice(currencyCode: string, amountMinor: number): string {
  if (currencyCode === 'JPY') return `¥${amountMinor}`;
  const value = (amountMinor / 100).toFixed(currencyCode === 'INR' ? 0 : 2);
  const sym =
    currencyCode === 'INR'
      ? '₹'
      : currencyCode === 'GBP'
      ? '£'
      : currencyCode === 'EUR'
      ? '€'
      : '$';
  return `${sym}${value}`;
}

export function getInitials(name: string): string {
  return (name || 'F')
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}
