import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { PostCard } from '../components/PostCard';
import type { AppRoute, PostItem, SelfUser } from '../types';

export function PostDetailView({
  postId,
  currentUser,
  onNavigate,
  onToast,
}: {
  postId: number;
  currentUser: SelfUser;
  onNavigate: (r: AppRoute) => void;
  onToast: (msg: string) => void;
}) {
  const [post, setPost] = useState<PostItem | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    authFetch(`/api/posts/${postId}?lang=${currentUser.preferredLanguage}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setPost(d?.post ?? null))
      .finally(() => setLoading(false));
  }, [postId, currentUser.preferredLanguage]);

  return (
    <div className="max-w-2xl mx-auto px-4 py-5 space-y-4">
      <button
        type="button"
        onClick={() => onNavigate({ view: 'feed' })}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-brand"
      >
        <ArrowLeft className="w-4 h-4" /> Back to feed
      </button>
      {loading ? (
        <div className="py-12 text-center text-sm text-ink-subtle">Loading post…</div>
      ) : !post ? (
        <div className="bg-surface border border-hairline rounded-2xl p-8 text-center text-sm text-ink-subtle">
          This post is unavailable or has been removed.
        </div>
      ) : (
        <PostCard
          post={post}
          currentUser={currentUser}
          onNavigate={onNavigate}
          onRequireAuth={() => {}}
          onToast={onToast}
          onDeleted={() => onNavigate({ view: 'feed' })}
          defaultExpandComments
        />
      )}
    </div>
  );
}
