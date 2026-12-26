import { useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Flag,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Quote,
  Repeat2,
  Send,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  formatRelativeTime,
  type AppRoute,
  type CommentItem,
  type PostItem,
  type SelfUser,
} from '../types';
import { Avatar } from './Avatar';
import { TranslatableText } from './TranslatableText';

const REPORT_REASONS = [
  'Spam or misleading links',
  'Harassment or bullying',
  'Hate speech or abuse',
  'Minor safety concern',
  'Sensitive or unsafe media',
  'Scam or impersonation',
];

function SafeMediaImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="w-full h-64 bg-tint flex items-center justify-center text-sm text-ink-subtle">
        Image unavailable
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full max-h-[520px] object-cover bg-tint"
    />
  );
}

export function PostCard({
  post,
  currentUser,
  onNavigate,
  onRequireAuth,
  onDeleted,
  onToast,
  onPostCreated,
  defaultExpandComments = false,
}: {
  post: PostItem;
  currentUser: SelfUser | null;
  onNavigate: (route: AppRoute) => void;
  onRequireAuth: () => void;
  onDeleted?: (postId: number) => void;
  onToast: (msg: string) => void;
  onPostCreated?: (post: PostItem) => void;
  defaultExpandComments?: boolean;
}) {
  const [liked, setLiked] = useState(post.viewerHasLiked);
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [bookmarked, setBookmarked] = useState(post.viewerHasBookmarked);
  const [repostCount, setRepostCount] = useState(post.repostCount);
  const [quoteCount, setQuoteCount] = useState(post.quoteCount);
  const [shareCount, setShareCount] = useState(post.shareCount);
  const [commentCount, setCommentCount] = useState(post.commentCount);

  const [menuOpen, setMenuOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(defaultExpandComments);
  const [comments, setComments] = useState<CommentItem[] | null>(null);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);

  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quoteCaption, setQuoteCaption] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');

  const prefLang = currentUser?.preferredLanguage ?? 'en';
  const autoTranslate = currentUser?.autoTranslatePosts ?? true;

  const ensureCommentsLoaded = async () => {
    setLoadingComments(true);
    try {
      const res = await authFetch(`/api/posts/${post.id}/comments?lang=${prefLang}`);
      const data = await res.json();
      if (res.ok) setComments(data.comments ?? []);
    } finally {
      setLoadingComments(false);
    }
  };

  const toggleComments = async () => {
    const next = !commentsOpen;
    setCommentsOpen(next);
    if (next && comments === null) await ensureCommentsLoaded();
  };

  const handleLike = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const prevLiked = liked;
    const prevCount = likeCount;
    setLiked(!prevLiked);
    setLikeCount(Math.max(0, prevCount + (prevLiked ? -1 : 1)));
    const res = await authFetch(`/api/posts/${post.id}/like`, { method: 'POST' });
    if (res.ok) {
      const d = await res.json();
      setLiked(d.liked);
      setLikeCount(d.likeCount);
    } else {
      setLiked(prevLiked);
      setLikeCount(prevCount);
    }
  };

  const handleBookmark = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const next = !bookmarked;
    setBookmarked(next);
    const res = await authFetch(`/api/posts/${post.id}/bookmark`, { method: 'POST' });
    if (res.ok) {
      const d = await res.json();
      setBookmarked(d.bookmarked);
      onToast(d.bookmarked ? 'Saved to bookmarks.' : 'Removed from bookmarks.');
    }
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/?post=${post.id}`;
    try {
      await navigator.clipboard.writeText(url);
      onToast('Post link copied.');
    } catch {
      onToast('Link ready to share.');
    }
    const res = await authFetch(`/api/posts/${post.id}/share`, {
      method: 'POST',
      body: JSON.stringify({ channel: 'COPY_LINK' }),
    });
    if (res.ok) {
      const d = await res.json();
      setShareCount(d.shareCount);
    }
  };

  const handleRepost = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const res = await authFetch('/api/posts', {
      method: 'POST',
      body: JSON.stringify({
        postType: 'REPOST',
        repostOfId: post.id,
        caption: '',
        originalLanguage: prefLang,
        visibility: 'PUBLIC',
      }),
    });
    if (res.ok) {
      const d = await res.json();
      setRepostCount((c) => c + 1);
      onPostCreated?.(d.post);
      onToast('Reposted to your feed.');
    } else {
      const d = await res.json();
      onToast(d.error || 'Could not repost.');
    }
  };

  const submitQuote = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const res = await authFetch('/api/posts', {
      method: 'POST',
      body: JSON.stringify({
        postType: 'QUOTE',
        repostOfId: post.id,
        caption: quoteCaption,
        originalLanguage: prefLang,
        visibility: 'PUBLIC',
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setQuoteCount((c) => c + 1);
      setQuoteCaption('');
      setQuoteOpen(false);
      onPostCreated?.(d.post);
      onToast('Quote post published.');
    } else {
      onToast(d.error || 'Could not publish quote.');
    }
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!commentDraft.trim()) return;
    const res = await authFetch(`/api/posts/${post.id}/comments`, {
      method: 'POST',
      body: JSON.stringify({
        content: commentDraft.trim(),
        parentCommentId: replyTo?.id ?? null,
        originalLanguage: prefLang,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      setComments((prev) => [...(prev ?? []), d.comment]);
      setCommentCount((c) => c + 1);
      setCommentDraft('');
      setReplyTo(null);
    } else {
      onToast(d.error || 'Could not add comment.');
    }
  };

  const toggleCommentLike = async (commentId: number) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const res = await authFetch(`/api/comments/${commentId}/like`, { method: 'POST' });
    if (res.ok) {
      const d = await res.json();
      setComments((prev) =>
        (prev ?? []).map((c) =>
          c.id === commentId ? { ...c, viewerHasLiked: d.liked, likeCount: d.likeCount } : c
        )
      );
    }
  };

  const handleDelete = async () => {
    const res = await authFetch(`/api/posts/${post.id}`, { method: 'DELETE' });
    if (res.ok) {
      onToast('Post deleted.');
      onDeleted?.(post.id);
    }
    setMenuOpen(false);
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const res = await authFetch('/api/reports', {
      method: 'POST',
      body: JSON.stringify({
        targetType: 'POST',
        targetId: post.id,
        reportedUserId: post.authorId,
        reason: reportReason,
        details: reportDetails,
      }),
    });
    if (res.ok) {
      onToast('Report submitted for moderation review.');
      setReportOpen(false);
      setReportDetails('');
    } else {
      const d = await res.json();
      onToast(d.error || 'Could not submit report.');
    }
  };

  const author = post.author;
  const canDelete = currentUser && (currentUser.id === post.authorId || currentUser.isAdmin);
  const topLevelComments = (comments ?? []).filter((c) => !c.parentCommentId);
  const repliesByParent = new Map<number, CommentItem[]>();
  for (const c of comments ?? []) {
    if (c.parentCommentId) {
      const arr = repliesByParent.get(c.parentCommentId) ?? [];
      arr.push(c);
      repliesByParent.set(c.parentCommentId, arr);
    }
  }

  return (
    <article className="bg-surface border border-hairline rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => author && onNavigate({ view: 'profile', username: author.username })}
            className="shrink-0"
          >
            <Avatar src={author?.avatarUrl} name={author?.displayName ?? 'Fan'} size={40} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => author && onNavigate({ view: 'profile', username: author.username })}
                className="font-semibold text-sm text-ink hover:text-brand truncate"
              >
                {author?.displayName ?? 'IFC Member'}
              </button>
              {author?.isVerified && (
                <CheckCircle2 className="w-3.5 h-3.5 text-brand shrink-0" aria-label="Verified" />
              )}
              {author?.isPremium && (
                <span className="text-[11px] font-semibold text-brand">· PRO</span>
              )}
              <span className="text-xs text-ink-subtle tabular-nums">
                · {formatRelativeTime(post.createdAt)}
              </span>
            </div>
            <div className="text-xs text-ink-subtle truncate">
              @{author?.username}
              {post.community && (
                <>
                  {' · '}
                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'community', slug: post.community!.slug })}
                    className="hover:text-brand font-medium"
                  >
                    {post.community.name}
                  </button>
                </>
              )}
              {post.isPinned && ' · Pinned'}
            </div>
          </div>
        </div>

        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="p-2 rounded-full text-ink-subtle hover:bg-tint hover:text-ink min-w-[36px] min-h-[36px] inline-flex items-center justify-center"
            aria-label="Post options"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 mt-1 w-44 bg-surface border border-hairline rounded-xl shadow-lg py-1 z-20">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onNavigate({ view: 'post', postId: post.id });
                }}
                className="w-full text-left px-3 py-2 text-sm text-ink hover:bg-tint"
              >
                Open post link
              </button>
              {!canDelete && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setReportOpen(true);
                  }}
                  className="w-full text-left px-3 py-2 text-sm text-danger hover:bg-tint flex items-center gap-2"
                >
                  <Flag className="w-3.5 h-3.5" /> Report post
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="w-full text-left px-3 py-2 text-sm text-danger hover:bg-tint flex items-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete post
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Caption */}
      {post.caption && (
        <div className="px-4 pb-3 text-[15px] text-ink">
          <TranslatableText
            targetType="POST"
            targetId={post.id}
            text={post.caption}
            sourceLanguage={post.originalLanguage}
            preferredLanguage={prefLang}
            autoTranslate={autoTranslate}
            initialTranslation={post.translation}
          />
          {post.hashtagsJson?.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-x-2.5 gap-y-1 text-xs font-medium text-brand">
              {post.hashtagsJson.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onNavigate({ view: 'explore' })}
                  className="hover:underline"
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Media */}
      {post.mediaJson?.length > 0 && (
        <div className={post.mediaJson.length > 1 ? 'grid grid-cols-2 gap-0.5 bg-hairline' : ''}>
          {post.mediaJson.map((m, idx) =>
            m.mediaType === 'VIDEO' ? (
              <video
                key={idx}
                src={m.url}
                controls
                playsInline
                className="w-full max-h-[520px] bg-ink object-contain"
              />
            ) : (
              <SafeMediaImage key={idx} src={m.url} alt={m.altText || 'Fan post media'} />
            )
          )}
        </div>
      )}

      {/* Quoted or Reposted original */}
      {post.quotedPost && (
        <div className="mx-4 my-3 p-3 rounded-xl border border-hairline bg-canvas">
          <div className="flex items-center gap-2 text-xs text-ink-subtle mb-1.5">
            <Avatar
              src={post.quotedPost.author?.avatarUrl}
              name={post.quotedPost.author?.displayName ?? 'Fan'}
              size={22}
            />
            <span className="font-semibold text-ink">{post.quotedPost.author?.displayName}</span>
            <span>@{post.quotedPost.author?.username}</span>
            <span>· {formatRelativeTime(post.quotedPost.createdAt)}</span>
          </div>
          {post.quotedPost.caption && (
            <TranslatableText
              targetType="POST"
              targetId={post.quotedPost.id}
              text={post.quotedPost.caption}
              sourceLanguage={post.quotedPost.originalLanguage}
              preferredLanguage={prefLang}
              autoTranslate={autoTranslate}
              initialTranslation={post.quotedPost.translation}
              className="text-sm text-ink-muted"
            />
          )}
          {post.quotedPost.mediaJson?.[0] && (
            <div className="mt-2 rounded-lg overflow-hidden border border-hairline">
              <SafeMediaImage
                src={post.quotedPost.mediaJson[0].url}
                alt={post.quotedPost.mediaJson[0].altText || 'Quoted post media'}
              />
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-between px-3 py-2 border-t border-hairline">
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={handleLike}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
              liked ? 'text-danger bg-rose-50' : 'text-ink-muted hover:bg-tint hover:text-ink'
            }`}
          >
            <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
            <span className="tabular-nums">{likeCount}</span>
          </button>

          <button
            type="button"
            onClick={toggleComments}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-sm font-medium text-ink-muted hover:bg-tint hover:text-ink whitespace-nowrap shrink-0 min-h-[40px]"
          >
            <MessageCircle className="w-4 h-4" />
            <span className="tabular-nums">{commentCount}</span>
          </button>

          <button
            type="button"
            onClick={handleRepost}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-sm font-medium text-ink-muted hover:bg-tint hover:text-ink whitespace-nowrap shrink-0 min-h-[40px]"
            title="Repost"
          >
            <Repeat2 className="w-4 h-4" />
            <span className="tabular-nums">{repostCount}</span>
          </button>

          <button
            type="button"
            onClick={() => (currentUser ? setQuoteOpen(true) : onRequireAuth())}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-sm font-medium text-ink-muted hover:bg-tint hover:text-ink whitespace-nowrap shrink-0 min-h-[40px]"
            title="Quote post"
          >
            <Quote className="w-4 h-4" />
            <span className="tabular-nums">{quoteCount}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-sm font-medium text-ink-muted hover:bg-tint hover:text-ink whitespace-nowrap shrink-0 min-h-[40px]"
            title="Share link"
          >
            <Share2 className="w-4 h-4" />
            <span className="tabular-nums hidden sm:inline">{shareCount}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleBookmark}
          className={`p-2 rounded-xl min-w-[40px] min-h-[40px] inline-flex items-center justify-center ${
            bookmarked ? 'text-brand bg-brand-soft' : 'text-ink-muted hover:bg-tint hover:text-ink'
          }`}
          aria-label="Bookmark post"
        >
          <Bookmark className={`w-4 h-4 ${bookmarked ? 'fill-current' : ''}`} />
        </button>
      </div>

      {/* Threaded Comments */}
      {commentsOpen && (
        <div className="border-t border-hairline bg-canvas px-4 py-3 space-y-3">
          {loadingComments ? (
            <p className="text-xs text-ink-subtle">Loading comments…</p>
          ) : topLevelComments.length === 0 ? (
            <p className="text-xs text-ink-subtle">No comments yet. Start the conversation.</p>
          ) : (
            <div className="space-y-3">
              {topLevelComments.map((c) => (
                <div key={c.id} className="space-y-2">
                  <div className="flex items-start gap-2.5">
                    <Avatar src={c.author?.avatarUrl} name={c.author?.displayName ?? 'Fan'} size={28} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-semibold text-ink">{c.author?.displayName}</span>
                        <span className="text-ink-subtle">· {formatRelativeTime(c.createdAt)}</span>
                      </div>
                      <TranslatableText
                        targetType="COMMENT"
                        targetId={c.id}
                        text={c.content}
                        sourceLanguage={c.originalLanguage}
                        preferredLanguage={prefLang}
                        autoTranslate={currentUser?.autoTranslateComments ?? true}
                        initialTranslation={c.translation}
                        className="text-sm text-ink mt-0.5"
                      />
                      <div className="flex items-center gap-3 mt-1 text-xs text-ink-subtle">
                        <button
                          type="button"
                          onClick={() => toggleCommentLike(c.id)}
                          className={`inline-flex items-center gap-1 ${
                            c.viewerHasLiked ? 'text-danger font-medium' : 'hover:text-ink'
                          }`}
                        >
                          <Heart className={`w-3 h-3 ${c.viewerHasLiked ? 'fill-current' : ''}`} />
                          <span className="tabular-nums">{c.likeCount}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setReplyTo(c)}
                          className="hover:text-brand font-medium"
                        >
                          Reply
                        </button>
                      </div>
                    </div>
                  </div>
                  {(repliesByParent.get(c.id) ?? []).map((r) => (
                    <div key={r.id} className="flex items-start gap-2 pl-9">
                      <Avatar src={r.author?.avatarUrl} name={r.author?.displayName ?? 'Fan'} size={24} />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs">
                          <span className="font-semibold text-ink">{r.author?.displayName}</span>
                          <span className="text-ink-subtle"> · {formatRelativeTime(r.createdAt)}</span>
                        </div>
                        <TranslatableText
                          targetType="COMMENT"
                          targetId={r.id}
                          text={r.content}
                          sourceLanguage={r.originalLanguage}
                          preferredLanguage={prefLang}
                          autoTranslate={currentUser?.autoTranslateComments ?? true}
                          initialTranslation={r.translation}
                          className="text-sm text-ink mt-0.5"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          <form onSubmit={submitComment} className="pt-1 space-y-1.5">
            {replyTo && (
              <div className="flex items-center justify-between text-xs text-brand">
                <span>Replying to @{replyTo.author?.username}</span>
                <button type="button" onClick={() => setReplyTo(null)} className="hover:underline">
                  Cancel
                </button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                placeholder={currentUser ? 'Add a comment…' : 'Sign in to comment'}
                className="flex-1 bg-surface border border-hairline rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-brand"
              />
              <button
                type="submit"
                disabled={!commentDraft.trim()}
                className="bg-brand hover:bg-brand-hover disabled:opacity-40 text-white p-2.5 rounded-xl shrink-0"
                aria-label="Send comment"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quote Modal */}
      {quoteOpen && (
        <div className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4">
          <div className="bg-surface border border-hairline rounded-2xl w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-base text-ink">Quote post</h3>
              <button type="button" onClick={() => setQuoteOpen(false)} className="p-1 text-ink-subtle hover:text-ink">
                <X className="w-5 h-5" />
              </button>
            </div>
            <textarea
              value={quoteCaption}
              onChange={(e) => setQuoteCaption(e.target.value)}
              rows={3}
              placeholder="Add your thoughts in any language…"
              className="w-full border border-hairline rounded-xl p-3 text-sm focus:outline-none focus:border-brand resize-none"
            />
            <div className="p-3 rounded-xl bg-canvas border border-hairline text-sm text-ink-muted line-clamp-3">
              <span className="font-semibold text-ink">@{author?.username}: </span>
              {post.caption}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuoteOpen(false)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-ink-muted hover:bg-tint"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitQuote}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-brand text-white hover:bg-brand-hover"
              >
                Publish quote
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportOpen && (
        <div className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4">
          <form
            onSubmit={handleReportSubmit}
            className="bg-surface border border-hairline rounded-2xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-base text-ink">Report content</h3>
              <button type="button" onClick={() => setReportOpen(false)} className="p-1 text-ink-subtle hover:text-ink">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-ink-muted">
              Our moderation team reviews every safety report privately.
            </p>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full border border-hairline rounded-xl px-3 py-2.5 text-sm bg-surface focus:outline-none focus:border-brand"
            >
              {REPORT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <textarea
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              rows={3}
              placeholder="Optional context for moderators…"
              className="w-full border border-hairline rounded-xl p-3 text-sm focus:outline-none focus:border-brand resize-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-ink-muted hover:bg-tint"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-danger text-white hover:opacity-90"
              >
                Submit report
              </button>
            </div>
          </form>
        </div>
      )}
    </article>
  );
}
