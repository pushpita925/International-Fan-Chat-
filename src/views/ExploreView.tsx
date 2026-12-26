import { useEffect, useState } from 'react';
import { Hash, Search, Users } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { Avatar } from '../components/Avatar';
import { PostCard } from '../components/PostCard';
import type { AppRoute, CommunitySummary, PostItem, PublicUser, SelfUser } from '../types';

export function ExploreView({
  currentUser,
  onNavigate,
  onToast,
}: {
  currentUser: SelfUser;
  onNavigate: (r: AppRoute) => void;
  onToast: (msg: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [activeTag, setActiveTag] = useState('');
  const [trendingTags, setTrendingTags] = useState<Array<{ tag: string; count: number }>>([]);
  const [communities, setCommunities] = useState<CommunitySummary[]>([]);
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      authFetch(`/api/explore?q=${encodeURIComponent(query)}`)
        .then((r) => r.json())
        .then((d) => {
          setTrendingTags(d.trendingTags ?? []);
          setCommunities(d.communities ?? []);
          setUsers(d.users ?? []);
        })
        .catch(() => {});

      const feedParams = new URLSearchParams({ mode: 'discover', lang: currentUser.preferredLanguage });
      if (query) feedParams.set('q', query);
      if (activeTag) feedParams.set('tag', activeTag);
      authFetch(`/api/feed?${feedParams.toString()}`)
        .then((r) => r.json())
        .then((d) => setPosts(d.posts ?? []))
        .catch(() => {});
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, activeTag, currentUser.preferredLanguage]);

  return (
    <div className="max-w-5xl mx-auto px-4 py-5 space-y-6">
      <div className="space-y-3">
        <h1 className="text-xl font-bold text-ink">Explore global fandoms</h1>
        <div className="relative">
          <Search className="w-4 h-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search posts, fans, or communities…"
            className="w-full bg-surface border border-hairline rounded-2xl pl-10 pr-4 py-3 text-sm focus:outline-none focus:border-brand"
          />
        </div>
      </div>

      {/* Trending Hashtags */}
      {trendingTags.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {activeTag && (
            <button
              type="button"
              onClick={() => setActiveTag('')}
              className="px-3 py-1.5 rounded-xl bg-brand text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Clear #{activeTag}
            </button>
          )}
          {trendingTags.map((t) => (
            <button
              key={t.tag}
              type="button"
              onClick={() => setActiveTag(t.tag === activeTag ? '' : t.tag)}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 ${
                activeTag === t.tag
                  ? 'bg-brand text-white border-brand'
                  : 'bg-surface border-hairline text-ink-muted hover:bg-tint'
              }`}
            >
              <Hash className="w-3 h-3" />
              {t.tag}
              <span className="opacity-70 tabular-nums">{t.count}</span>
            </button>
          ))}
        </div>
      )}

      {/* Fans & Communities Grid */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-surface border border-hairline rounded-2xl p-4 space-y-3">
          <div className="text-sm font-semibold text-ink">Fans to follow</div>
          <div className="space-y-2.5">
            {users.slice(0, 5).map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => onNavigate({ view: 'profile', username: u.username })}
                className="w-full flex items-center gap-3 p-2 -mx-2 rounded-xl hover:bg-tint text-left"
              >
                <Avatar src={u.avatarUrl} name={u.displayName} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-ink truncate">{u.displayName}</div>
                  <div className="text-xs text-ink-subtle truncate">
                    @{u.username} · {u.followerCount} followers
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-surface border border-hairline rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Users className="w-4 h-4 text-brand" /> Communities
          </div>
          <div className="space-y-2.5">
            {communities.slice(0, 5).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onNavigate({ view: 'community', slug: c.slug })}
                className="w-full flex items-center justify-between gap-3 p-2 -mx-2 rounded-xl hover:bg-tint text-left"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">{c.name}</div>
                  <div className="text-xs text-ink-subtle truncate">{c.description}</div>
                </div>
                <span className="text-xs text-ink-subtle tabular-nums shrink-0">
                  {c.memberCount.toLocaleString()}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Matching Posts */}
      <div className="space-y-4">
        <h2 className="text-sm font-semibold text-ink">Posts</h2>
        {posts.length === 0 ? (
          <div className="bg-surface border border-hairline rounded-2xl p-8 text-center text-sm text-ink-subtle">
            No matching posts found.
          </div>
        ) : (
          posts.map((p) => (
            <PostCard
              key={p.id}
              post={p}
              currentUser={currentUser}
              onNavigate={onNavigate}
              onRequireAuth={() => {}}
              onToast={onToast}
            />
          ))
        )}
      </div>
    </div>
  );
}
