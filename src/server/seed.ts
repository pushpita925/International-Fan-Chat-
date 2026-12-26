import crypto from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  communities,
  communityMembers,
  contentTranslations,
  conversations,
  follows,
  messages,
  posts,
  stickerPacks,
  users,
} from '../db/schema.ts';

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text).digest('hex');
}

const IMG_HERO = '/src/assets/images/hero_concert_lavender_1798266679261.jpg';
const IMG_SEOUL = '/src/assets/images/post_seoul_stage_1798266679455.jpg';
const IMG_TOKYO = '/src/assets/images/post_tokyo_vinyl_1798266678656.jpg';
const IMG_MUMBAI = '/src/assets/images/post_mumbai_meetup_1798266680445.jpg';
const IMG_BANNER = '/src/assets/images/community_banner_global_1798266679480.jpg';
const IMG_AVATAR = '/src/assets/images/avatar_fan_portrait_1798266680362.jpg';

let seedPromise: Promise<void> | null = null;

export async function ensureSeedData(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = runSeed().catch((err) => {
    console.error('Seed failed:', err);
    seedPromise = null;
  });
  return seedPromise;
}

async function runSeed(): Promise<void> {
  // Always ensure sticker packs exist (idempotent)
  const existingPacks = await db.select({ cnt: sql<number>`count(*)::int` }).from(stickerPacks);
  if ((existingPacks[0]?.cnt ?? 0) === 0) {
    await db
      .insert(stickerPacks)
      .values([
        {
          slug: 'ifc-lavender-starter',
          title: 'Lavender Fan Club',
          description: 'Expressive everyday stickers included with every free IFC account.',
          accessType: 'FREE',
          isAnimated: false,
          sortOrder: 1,
          stickersJson: [
            { code: ':ifc_heart:', label: 'Lavender Heart', variant: 'heart', color: '#7C3AED', accent: '#DDD6FE' },
            { code: ':ifc_wave:', label: 'Hello Fans', variant: 'wave', color: '#6D28D9', accent: '#EDE9FE' },
            { code: ':ifc_note:', label: 'On Repeat', variant: 'note', color: '#5B21B6', accent: '#F3E8FF' },
            { code: ':ifc_globe:', label: 'Global Crew', variant: 'globe', color: '#4C1D95', accent: '#E9D5FF' },
          ],
        },
        {
          slug: 'ifc-vip-stage-animated',
          title: 'Tour Arena Animated',
          description: 'Motion stickers unlocked automatically with IFC Premium.',
          accessType: 'PREMIUM_ONLY',
          isAnimated: true,
          sortOrder: 2,
          stickersJson: [
            { code: ':ifc_crown:', label: 'Encore Crown', variant: 'crown', color: '#6D28D9', accent: '#F5D0FE' },
            { code: ':ifc_star:', label: 'Headliner Star', variant: 'star', color: '#7E22CE', accent: '#E9D5FF' },
            { code: ':ifc_mic:', label: 'Live Mic', variant: 'mic', color: '#5B21B6', accent: '#DDD6FE' },
            { code: ':ifc_confetti:', label: 'Arena Confetti', variant: 'confetti', color: '#9333EA', accent: '#FAE8FF' },
          ],
        },
        {
          slug: 'ifc-vinyl-nights',
          title: 'Midnight Vinyl Pack',
          description: 'Animated collector stickers for late-night listening rooms.',
          accessType: 'PREMIUM_ONLY',
          isAnimated: true,
          sortOrder: 3,
          stickersJson: [
            { code: ':ifc_spark:', label: 'Stage Pulse', variant: 'spark', color: '#6D28D9', accent: '#C4B5FD' },
            { code: ':ifc_ticket:', label: 'Front Row Pass', variant: 'ticket', color: '#4C1D95', accent: '#EDE9FE' },
          ],
        },
      ])
      .onConflictDoNothing();
  }

  // Only seed showcase creators, communities & multilingual posts once
  const existingCommunities = await db.select({ cnt: sql<number>`count(*)::int` }).from(communities);
  if ((existingCommunities[0]?.cnt ?? 0) > 0) return;

  const ensureCreator = async (data: {
    uid: string;
    email: string;
    username: string;
    displayName: string;
    bio: string;
    avatarUrl: string | null;
    countryCode: string;
    currencyCode: string;
    preferredLanguage: string;
    isPremium: boolean;
    isVerified: boolean;
  }) => {
    const found = await db.select().from(users).where(eq(users.uid, data.uid)).limit(1);
    if (found[0]) return found[0];
    const [created] = await db
      .insert(users)
      .values({
        ...data,
        ageTier: 'ADULT',
        isPrivate: false,
        spendingEnabled: true,
        onboardingComplete: true,
      })
      .returning();
    return created;
  };

  const mina = await ensureCreator({
    uid: 'seed_mina_seoul',
    email: 'mina.seoul@example.invalid',
    username: 'mina_seoul',
    displayName: 'Mina Park',
    bio: 'Concert photographer in Seoul. Sharing arena lighting frames & soundcheck moments.',
    avatarUrl: IMG_AVATAR,
    countryCode: 'KR',
    currencyCode: 'USD',
    preferredLanguage: 'ko',
    isPremium: true,
    isVerified: true,
  });

  const kenji = await ensureCreator({
    uid: 'seed_kenji_tokyo',
    email: 'kenji.tokyo@example.invalid',
    username: 'kenji_tokyo',
    displayName: 'Kenji Sato',
    bio: 'Collector of lilac vinyl pressings, 35mm film rolls, and Shibuya listening sessions.',
    avatarUrl: null,
    countryCode: 'JP',
    currencyCode: 'JPY',
    preferredLanguage: 'ja',
    isPremium: true,
    isVerified: true,
  });

  const ananya = await ensureCreator({
    uid: 'seed_ananya_mumbai',
    email: 'ananya.mumbai@example.invalid',
    username: 'ananya_mumbai',
    displayName: 'Ananya Deshmukh',
    bio: 'Organizing rooftop listening meetups and global watch parties from Mumbai.',
    avatarUrl: null,
    countryCode: 'IN',
    currencyCode: 'INR',
    preferredLanguage: 'hi',
    isPremium: true,
    isVerified: true,
  });

  // Follow graph between showcase creators
  await db
    .insert(follows)
    .values([
      { followerId: ananya.id, followingId: mina.id, status: 'ACCEPTED' },
      { followerId: mina.id, followingId: kenji.id, status: 'ACCEPTED' },
      { followerId: kenji.id, followingId: ananya.id, status: 'ACCEPTED' },
    ])
    .onConflictDoNothing();

  // Seed Communities (cap 50,000)
  const [globalMusic] = await db
    .insert(communities)
    .values({
      slug: 'global-music-arena',
      name: 'Global Music Arena',
      description:
        'Live tour updates, stage photography, and multilingual watch-party chats for fans around the world.',
      rules:
        '1. Respect every culture and language.\n2. Credit photographers when resharing.\n3. No spam links or leak spoilers.',
      bannerUrl: IMG_BANNER,
      ownerId: ananya.id,
      visibility: 'PUBLIC',
      maxMembers: 50000,
      memberCount: 3,
      slowModeSeconds: 5,
      primaryLanguage: 'en',
    })
    .returning();

  const [tokyoVinyl] = await db
    .insert(communities)
    .values({
      slug: 'tokyo-vinyl-club',
      name: 'Vinyl & 35mm Film Club',
      description:
        'Limited vinyl drops, turntable setups, and analog concert photography across Asia, Europe, and the Americas.',
      rules:
        '1. Share pressing details and liner notes.\n2. Keep trades in verified community channels.\n3. Be welcoming to newcomers.',
      bannerUrl: IMG_HERO,
      ownerId: kenji.id,
      visibility: 'PUBLIC',
      maxMembers: 50000,
      memberCount: 2,
      slowModeSeconds: 3,
      primaryLanguage: 'ja',
    })
    .returning();

  await db
    .insert(communityMembers)
    .values([
      { communityId: globalMusic.id, userId: ananya.id, role: 'OWNER', isApproved: true },
      { communityId: globalMusic.id, userId: mina.id, role: 'ADMIN', isApproved: true },
      { communityId: globalMusic.id, userId: kenji.id, role: 'MEMBER', isApproved: true },
      { communityId: tokyoVinyl.id, userId: kenji.id, role: 'OWNER', isApproved: true },
      { communityId: tokyoVinyl.id, userId: mina.id, role: 'MODERATOR', isApproved: true },
    ])
    .onConflictDoNothing();

  // Linked Community Chat rooms
  const [arenaChat] = await db
    .insert(conversations)
    .values({
      type: 'COMMUNITY_CHAT',
      communityId: globalMusic.id,
      title: 'Global Music Arena Chat',
      lastMessageAt: new Date(),
    })
    .returning();

  await db.insert(conversations).values({
    type: 'COMMUNITY_CHAT',
    communityId: tokyoVinyl.id,
    title: 'Vinyl & 35mm Film Chat',
    lastMessageAt: new Date(),
  });

  await db.insert(messages).values([
    {
      conversationId: arenaChat.id,
      senderId: ananya.id,
      messageType: 'SYSTEM',
      body: 'Welcome to Global Music Arena! Slow mode is set to 5 seconds during tour weekends.',
      originalLanguage: 'en',
    },
    {
      conversationId: arenaChat.id,
      senderId: mina.id,
      messageType: 'TEXT',
      body: '오늘 저녁 서울 리허설 사진 방금 피드에 올렸어요!',
      originalLanguage: 'ko',
    },
    {
      conversationId: arenaChat.id,
      senderId: kenji.id,
      messageType: 'TEXT',
      body: 'Amazing lighting! Joining the watch party from Tokyo shortly.',
      originalLanguage: 'en',
    },
  ]);

  // Multilingual Feed Posts with pre-cached English translations
  const koreanCaption =
    '오늘 서울 콘서트 리허설 현장이 정말 환상적이었어요! 보라색 조명과 은빛 꽃가루가 어우러진 순간을 전 세계 팬 여러분과 나눕니다.';
  const [post1] = await db
    .insert(posts)
    .values({
      authorId: mina.id,
      communityId: globalMusic.id,
      postType: 'ORIGINAL',
      visibility: 'PUBLIC',
      caption: koreanCaption,
      originalLanguage: 'ko',
      mediaJson: [
        {
          mediaType: 'IMAGE',
          url: IMG_SEOUL,
          altText: 'Performers on a curved Seoul concert stage under lavender spotlights and falling confetti',
        },
      ],
      hashtagsJson: ['seoultour', 'livemusic', 'stagephoto'],
      isPinned: true,
      likeCount: 148,
      commentCount: 2,
      quoteCount: 1,
      shareCount: 19,
    })
    .returning();

  const japaneseCaption =
    '今朝届いた限定のライラック色レコード。白いヘッドホンとフィルムカメラを並べて、静かな日曜日のリスニングセッションを始めました。';
  const [post2] = await db
    .insert(posts)
    .values({
      authorId: kenji.id,
      communityId: tokyoVinyl.id,
      postType: 'ORIGINAL',
      visibility: 'PUBLIC',
      caption: japaneseCaption,
      originalLanguage: 'ja',
      mediaJson: [
        {
          mediaType: 'IMAGE',
          url: IMG_TOKYO,
          altText: 'Translucent lilac vinyl record beside white headphones and a 35mm camera',
        },
      ],
      hashtagsJson: ['vinyl', 'tokyoclub', 'analog'],
      likeCount: 94,
      commentCount: 1,
      shareCount: 11,
    })
    .returning();

  const hindiCaption =
    'मुंबई की छत पर आज शाम दुनिया भर के प्रशंसकों के साथ संगीत और कहानियों की शानदार महफ़िल सजी। अगली मीटअप की तारीख जल्द ही घोषित होगी!';
  const [post3] = await db
    .insert(posts)
    .values({
      authorId: ananya.id,
      communityId: globalMusic.id,
      postType: 'ORIGINAL',
      visibility: 'PUBLIC',
      caption: hindiCaption,
      originalLanguage: 'hi',
      mediaJson: [
        {
          mediaType: 'IMAGE',
          url: IMG_MUMBAI,
          altText: 'Friends smiling together at a twilight rooftop meetup in Mumbai',
        },
      ],
      hashtagsJson: ['mumbai', 'fanmeetup', 'community'],
      likeCount: 112,
      commentCount: 0,
      shareCount: 14,
    })
    .returning();

  // Quote post from Ananya referencing Mina's Seoul photo
  await db.insert(posts).values({
    authorId: ananya.id,
    postType: 'QUOTE',
    visibility: 'PUBLIC',
    repostOfId: post1.id,
    caption:
      'Mumbai chapter is streaming the live encore together tonight. Translate this thread into your language and say hello!',
    originalLanguage: 'en',
    hashtagsJson: ['watchparty', 'globalfans'],
    likeCount: 63,
    commentCount: 0,
    shareCount: 8,
  });

  // Pre-cache translations for immediate smooth first view
  await db
    .insert(contentTranslations)
    .values([
      {
        targetType: 'POST',
        targetId: post1.id,
        targetLanguage: 'en',
        sourceLanguage: 'ko',
        sourceTextHash: sha256(koreanCaption),
        translatedText:
          "Today's Seoul concert rehearsal was unforgettable! Sharing this moment of lavender spotlights and silver confetti with fans everywhere.",
      },
      {
        targetType: 'POST',
        targetId: post2.id,
        targetLanguage: 'en',
        sourceLanguage: 'ja',
        sourceTextHash: sha256(japaneseCaption),
        translatedText:
          'This limited lilac vinyl pressing arrived this morning. Laid it out beside my white headphones and film camera for a quiet Sunday listening session.',
      },
      {
        targetType: 'POST',
        targetId: post3.id,
        targetLanguage: 'en',
        sourceLanguage: 'hi',
        sourceTextHash: sha256(hindiCaption),
        translatedText:
          'Wonderful evening on a Mumbai rooftop sharing music and stories with fans from across the globe. Next meetup date announced soon!',
      },
    ])
    .onConflictDoNothing();

  // Sync creator counts
  await db
    .update(users)
    .set({ followerCount: 1, followingCount: 1, postCount: 1 })
    .where(eq(users.id, mina.id));
  await db
    .update(users)
    .set({ followerCount: 1, followingCount: 1, postCount: 1 })
    .where(eq(users.id, kenji.id));
  await db
    .update(users)
    .set({ followerCount: 1, followingCount: 1, postCount: 2 })
    .where(eq(users.id, ananya.id));
}
