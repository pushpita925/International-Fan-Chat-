import { useEffect, useState } from 'react';
import { Film, Image as ImageIcon, Loader2, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  LANGUAGE_LABELS,
  type AppRoute,
  type CommunitySummary,
  type MediaAttachment,
  type SelfUser,
} from '../types';

export function CreatePostView({
  currentUser,
  initialCommunityId,
  onNavigate,
  onToast,
}: {
  currentUser: SelfUser;
  initialCommunityId?: number;
  onNavigate: (r: AppRoute) => void;
  onToast: (msg: string) => void;
}) {
  const [caption, setCaption] = useState('');
  const [language, setLanguage] = useState(currentUser.preferredLanguage || 'en');
  const [visibility, setVisibility] = useState<'PUBLIC' | 'FOLLOWERS_ONLY' | 'COMMUNITY_ONLY'>('PUBLIC');
  const [communityId, setCommunityId] = useState<string>(initialCommunityId ? String(initialCommunityId) : '');
  const [isNsfw, setIsNsfw] = useState(false);
  const [media, setMedia] = useState<MediaAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [myCommunities, setMyCommunities] = useState<CommunitySummary[]>([]);

  const maxVideoSeconds = currentUser.isPremium ? 300 : 60;

  useEffect(() => {
    authFetch('/api/communities')
      .then((r) => r.json())
      .then((d) => {
        const joined = (d.communities ?? []).filter(
          (c: CommunitySummary) => c.viewerMembership?.isApproved && !c.viewerMembership?.bannedAt
        );
        setMyCommunities(joined);
      })
      .catch(() => {});
  }, []);

  const readVideoDuration = (file: File): Promise<number> =>
    new Promise((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        URL.revokeObjectURL(video.src);
        resolve(Math.round(video.duration || 0));
      };
      video.onerror = () => resolve(0);
      video.src = URL.createObjectURL(file);
    });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      for (const file of files.slice(0, 6 - media.length)) {
        let durationSeconds: number | undefined;
        if (file.type.startsWith('video/')) {
          durationSeconds = await readVideoDuration(file);
          if (durationSeconds > maxVideoSeconds) {
            setError(
              `Video is ${durationSeconds}s long. Your ${
                currentUser.isPremium ? 'Premium' : 'Free'
              } plan supports up to ${maxVideoSeconds}s.`
            );
            continue;
          }
        }
        const form = new FormData();
        form.append('file', file);
        const res = await authFetch('/api/upload', { method: 'POST', body: form });
        const d = await res.json();
        if (!res.ok) {
          setError(d.error || 'Upload failed.');
        } else {
          setMedia((prev) => [
            ...prev,
            { mediaType: d.mediaType, url: d.url, durationSeconds, altText: file.name },
          ]);
        }
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caption.trim() && media.length === 0) {
      setError('Write a caption or attach a photo or video.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await authFetch('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          caption,
          originalLanguage: language,
          visibility: communityId ? visibility : visibility === 'COMMUNITY_ONLY' ? 'PUBLIC' : visibility,
          communityId: communityId ? Number(communityId) : null,
          isNsfw,
          mediaJson: media,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || 'Could not publish post.');
      } else {
        onToast('Post published.');
        if (communityId) {
          const found = myCommunities.find((c) => c.id === Number(communityId));
          if (found) {
            onNavigate({ view: 'community', slug: found.slug });
            return;
          }
        }
        onNavigate({ view: 'feed' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      <form
        onSubmit={handleSubmit}
        className="bg-surface border border-hairline rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div>
          <h1 className="text-xl font-bold text-ink">Create post</h1>
          <p className="text-xs text-ink-subtle mt-1">
            Share photos or videos ({currentUser.isPremium ? 'up to 5 min' : 'up to 60s on Free'}).
            Add #hashtags for discovery.
          </p>
        </div>

        <textarea
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          rows={5}
          placeholder="Write something in your language… Fans worldwide can translate it instantly."
          className="w-full border border-hairline rounded-2xl p-4 text-[15px] focus:outline-none focus:border-brand resize-none"
        />

        {/* Media Upload Controls */}
        <div className="space-y-3">
          <div className="flex items-center gap-3 flex-wrap">
            <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-tint hover:bg-tint-strong text-brand text-sm font-semibold cursor-pointer">
              <ImageIcon className="w-4 h-4" />
              <span>Add Photo / GIF</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-tint hover:bg-tint-strong text-brand text-sm font-semibold cursor-pointer">
              <Film className="w-4 h-4" />
              <span>Add Video</span>
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            {uploading && <Loader2 className="w-4 h-4 animate-spin text-brand" />}
          </div>

          {media.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {media.map((m, idx) => (
                <div key={idx} className="relative rounded-xl overflow-hidden border border-hairline bg-tint">
                  {m.mediaType === 'VIDEO' ? (
                    <video src={m.url} className="w-full h-32 object-cover" />
                  ) : (
                    <img src={m.url} alt={m.altText || 'Preview'} className="w-full h-32 object-cover" />
                  )}
                  <button
                    type="button"
                    onClick={() => setMedia((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute top-1.5 right-1.5 p-1 rounded-full bg-ink/70 text-white"
                    aria-label="Remove media"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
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
            <label className="block text-xs font-semibold text-ink-muted mb-1">Visibility</label>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as 'PUBLIC' | 'FOLLOWERS_ONLY' | 'COMMUNITY_ONLY')}
              className="w-full border border-hairline rounded-xl px-3 py-2 text-sm bg-surface"
            >
              <option value="PUBLIC">Public</option>
              <option value="FOLLOWERS_ONLY">Followers only</option>
              {communityId && <option value="COMMUNITY_ONLY">Community only</option>}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-muted mb-1">Community (Optional)</label>
            <select
              value={communityId}
              onChange={(e) => setCommunityId(e.target.value)}
              className="w-full border border-hairline rounded-xl px-3 py-2 text-sm bg-surface"
            >
              <option value="">Personal Feed</option>
              {myCommunities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-ink-muted">
          <input
            type="checkbox"
            checked={isNsfw}
            onChange={(e) => setIsNsfw(e.target.checked)}
            className="rounded border-hairline accent-brand"
          />
          Mark as sensitive media (hidden from minor accounts)
        </label>

        {error && <p className="text-sm text-danger font-medium">{error}</p>}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'feed' })}
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-ink-muted hover:bg-tint"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || uploading}
            className="px-6 py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-semibold disabled:opacity-60"
          >
            {submitting ? 'Publishing…' : 'Publish post'}
          </button>
        </div>
      </form>
    </div>
  );
}
