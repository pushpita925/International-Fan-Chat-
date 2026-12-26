import { useEffect, useState } from 'react';
import { Crown, Globe, Loader2, PlusSquare, Users, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { Avatar } from '../components/Avatar';
import { PostCard } from '../components/PostCard';
import {
  LANGUAGE_LABELS,
  type AppRoute,
  type CommunitySummary,
  type PostItem,
  type SelfUser,
  type StoryItem,
} from '../types';

export function HomeFeedView({
  currentUser,
  onNavigate,
  onToast,
  savedOnly = false,
}: {
  currentUser: SelfUser;
  onNavigate: (r: AppRoute) => void;
  onToast: (msg: string) => void;
  savedOnly?: boolean;
}) {
  const [mode, setMode] = useState<'discover' | 'following'>(savedOnly ? 'discover' : 'discover');
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [communities, setCommunities] = useState<CommunitySummary[]>([]);
  const [activeStory, setActiveStory] = useState<StoryItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);

  const loadFeed = async (offset = 0, append = false) => {
    setLoading(true);
    try {
      const feedMode = savedOnly ? 'saved' : mode;
      const res = await authFetch(
        `/api/feed?mode=${feedMode}&lang=${currentUser.preferredLanguage}&offset=${offset}&limit=12`
      );
      const data = await res.json();
      if (res.ok) {
        setPosts((prev) => (append ? [...prev, ...(data.posts ?? [])] : data.posts ?? []));
        setHasMore(Boolean(data.hasMore));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFeed(0, false);
  }, [mode, savedOnly, currentUser.preferredLanguage]);

  useEffect(() => {
    if (savedOnly) return;
    Promise.all([
      authFetch('/api/stories').then((r) => r.json()),
      authFetch('/api/communities').then((r) => r.json()),
    ])
      .then(([sData, cData]) => {
        setStories(sData.stories ?? []);
        setCommunities((cData.communities ?? []).slice(0, 4));
      })
      .catch(() => {});
  }, [savedOnly]);

  return (
    <div className="max-w-6xl mx-auto px-4 py-5 grid lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-8 space-y-5 min-w-0">
        {/* Header / Mode Switch */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          {savedOnly ? (
            <div>
              <h1 className="text-xl font-bold text-ink">Saved posts</h1>
              <p className="text-xs text-ink-subtle">Bookmarked photos, quotes, and threads</p>
            </div>
          ) : (
            <div className="inline-flex bg-surface border border-hairline rounded-xl p-1">
              <button
                type="button"
                onClick={() => setMode('discover')}
                className={`px-4 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap ${
                  mode === 'discover' ? 'bg-brand text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                Discover
              </button>
              <button
                type="button"
                onClick={() => setMode('following')}
                className={`px-4 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap ${
                  mode === 'following' ? 'bg-brand text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                Following
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onNavigate({ view: 'create' })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-semibold whitespace-nowrap shrink-0"
          >
            <PlusSquare className="w-4 h-4" /> New Post
          </button>
        </div>

        {/* Stories Strip */}
        {!savedOnly && stories.length > 0 && (
          <div className="bg-surface border border-hairline rounded-2xl p-3.5 overflow-x-auto">
            <div className="flex items-center gap-4 min-w-max">
              {stories.map((st) => (
                <button
                  key={st.postId}
                  type="button"
                  onClick={() => setActiveStory(st)}
                  className="flex flex-col items-center gap-1.5 w-[72px] shrink-0 group"
                >
                  <span className="p-0.5 rounded-full bg-gradient-to-tr from-brand to-purple-300">
                    <span className="block p-0.5 rounded-full bg-surface">
                      <Avatar src={st.author.avatarUrl} name={st.author.displayName} size={52} />
                    </span>
                  </span>
                  <span className="text-[11px] font-medium text-ink-muted group-hover:text-brand truncate w-full text-center">
                    {st.author.username}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Feed Stream */}
        {loading && posts.length === 0 ? (
          <div className="py-16 flex justify-center text-ink-subtle">
            <Loader2 className="w-6 h-6 animate-spin text-brand" />
          </div>
        ) : posts.length === 0 ? (
          <div className="bg-surface border border-hairline rounded-2xl p-10 text-center space-y-2">
            <p className="font-semibold text-ink">
              {savedOnly
                ? 'No saved posts yet'
                : mode === 'following'
                ? 'Follow fans to fill this feed'
                : 'No posts available yet'}
            </p>
            <p className="text-sm text-ink-muted">
              {savedOnly
                ? 'Tap the bookmark icon on any post to save it here.'
                : 'Switch to Discover or create the first post in your community.'}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                currentUser={currentUser}
                onNavigate={onNavigate}
                onRequireAuth={() => {}}
                onToast={onToast}
                onDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
                onPostCreated={(newP) => setPosts((prev) => [newP, ...prev])}
              />
            ))}
            {hasMore && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => void loadFeed(posts.length, true)}
                  disabled={loading}
                  className="px-5 py-2.5 rounded-xl bg-surface border border-hairline hover:bg-tint text-sm font-semibold text-ink"
                >
                  {loading ? 'Loading…' : 'Load more posts'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Discovery Rail */}
      <aside className="hidden lg:block lg:col-span-4 space-y-4 sticky top-5">
        <div className="bg-surface border border-hairline rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Globe className="w-4 h-4 text-brand" /> Reading language
          </div>
          <p className="text-xs text-ink-muted">
            Posts translate into{' '}
            <strong className="text-ink">
              {LANGUAGE_LABELS[currentUser.preferredLanguage] ?? currentUser.preferredLanguage}
            </strong>
            . Toggle any post back to original anytime.
          </p>
          <button
            type="button"
            onClick={() => onNavigate({ view: 'settings' })}
            className="text-xs font-semibold text-brand hover:underline"
          >
            Change language preferences
          </button>
        </div>

        <div className="bg-surface border border-hairline rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Users className="w-4 h-4 text-brand" /> Large communities
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'communities' })}
              className="text-xs font-semibold text-brand hover:underline"
            >
              See all
            </button>
          </div>
          <div className="space-y-3">
            {communities.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onNavigate({ view: 'community', slug: c.slug })}
                className="w-full text-left flex items-center justify-between gap-2 hover:bg-tint p-2 -mx-2 rounded-xl transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">{c.name}</div>
                  <div className="text-xs text-ink-subtle tabular-nums">
                    {c.memberCount.toLocaleString()} / {c.maxMembers.toLocaleString()} members
                  </div>
                </div>
                <span className="text-xs font-semibold text-brand shrink-0">Open</span>
              </button>
            ))}
          </div>
        </div>

        {!currentUser.isPremium && (
          <div className="bg-brand-soft border border-hairline rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-bold text-ink">
              <Crown className="w-4 h-4 text-brand" /> IFC Premium
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              Unlock animated sticker packs, 5-minute video uploads, and priority community perks.
              ₹100/mo in India or local currency worldwide (test mode).
            </p>
            <button
              type="button"
              onClick={() => onNavigate({ view: 'premium' })}
              className="w-full py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-semibold"
            >
              View plans
            </button>
          </div>
        )}
      </aside>

      {/* Story Viewer Modal */}
      {activeStory && (
        <div
          className="fixed inset-0 z-50 bg-ink/85 flex items-center justify-center p-4"
          onClick={() => setActiveStory(null)}
        >
          <div
            className="bg-surface rounded-3xl overflow-hidden max-w-md w-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-hairline">
              <div className="flex items-center gap-2.5">
                <Avatar src={activeStory.author.avatarUrl} name={activeStory.author.displayName} size={32} />
                <div>
                  <div className="text-sm font-semibold text-ink">{activeStory.author.displayName}</div>
                  <div className="text-[11px] text-ink-subtle">@{activeStory.author.username}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveStory(null)}
                className="p-1.5 rounded-lg text-ink-subtle hover:bg-tint"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {activeStory.media.mediaType === 'VIDEO' ? (
              <video src={activeStory.media.url} controls autoPlay className="w-full max-h-[60vh] bg-ink" />
            ) : (
              <img
                src={activeStory.media.url}
                alt={activeStory.media.altText || 'Story frame'}
                className="w-full max-h-[60vh] object-cover bg-tint"
              />
            )}
            <div className="p-4 flex items-center justify-between gap-3">
              <p className="text-sm text-ink-muted line-clamp-2">{activeStory.caption}</p>
              <button
                type="button"
                onClick={() => {
                  const id = activeStory.postId;
                  setActiveStory(null);
                  onNavigate({ view: 'post', postId: id });
                }}
                className="text-xs font-semibold text-brand whitespace-nowrap shrink-0"
              >
                View post
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
