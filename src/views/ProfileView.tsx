import { useEffect, useState } from 'react';
import { Ban, Camera, CheckCircle2, Lock, MessageCircle, VolumeX, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { Avatar } from '../components/Avatar';
import { PostCard } from '../components/PostCard';
import type { AppRoute, PostItem, PublicUser, SelfUser } from '../types';

export function ProfileView({
  username,
  currentUser,
  onNavigate,
  onUserUpdated,
  onToast,
}: {
  username: string;
  currentUser: SelfUser;
  onNavigate: (r: AppRoute) => void;
  onUserUpdated: (u: SelfUser) => void;
  onToast: (msg: string) => void;
}) {
  const [profile, setProfile] = useState<PublicUser | null>(null);
  const [followStatus, setFollowStatus] = useState<string | null>(null);
  const [isBlocked, setIsBlocked] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [canSeePosts, setCanSeePosts] = useState(true);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [editOpen, setEditOpen] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [connectionsModal, setConnectionsModal] = useState<{ kind: 'followers' | 'following'; users: PublicUser[] } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/profiles/${username}`);
      if (!res.ok) {
        onToast('Profile not found.');
        onNavigate({ view: 'feed' });
        return;
      }
      const d = await res.json();
      setProfile(d.profile);
      setFollowStatus(d.followStatus);
      setIsBlocked(Boolean(d.isBlocked));
      setIsMuted(Boolean(d.isMuted));
      setCanSeePosts(Boolean(d.canSeePosts));
      setPosts(d.posts ?? []);
      setDisplayName(d.profile.displayName);
      setBio(d.profile.bio);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [username]);

  if (loading || !profile) {
    return <div className="p-8 text-center text-sm text-ink-subtle">Loading profile…</div>;
  }

  const isSelf = currentUser.id === profile.id;

  const handleFollow = async () => {
    const res = await authFetch(`/api/profiles/${profile.username}/follow`, { method: 'POST' });
    const d = await res.json();
    if (res.ok) {
      setFollowStatus(d.followStatus);
      await load();
    } else {
      onToast(d.error || 'Could not update follow.');
    }
  };

  const handleMessage = async () => {
    const res = await authFetch('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ type: 'DIRECT', targetUsername: profile.username }),
    });
    const d = await res.json();
    if (res.ok) {
      onNavigate({ view: 'messages', convId: d.conversation.id });
    } else {
      onToast(d.error || 'Cannot message this user.');
    }
  };

  const toggleBlock = async () => {
    const res = await authFetch(`/api/profiles/${profile.username}/block`, { method: 'POST' });
    if (res.ok) {
      const d = await res.json();
      setIsBlocked(d.blocked);
      onToast(d.blocked ? 'User blocked.' : 'User unblocked.');
    }
  };

  const toggleMute = async () => {
    const res = await authFetch(`/api/profiles/${profile.username}/mute`, { method: 'POST' });
    if (res.ok) {
      const d = await res.json();
      setIsMuted(d.muted);
      onToast(d.muted ? 'User muted.' : 'User unmuted.');
    }
  };

  const uploadAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    const upRes = await authFetch('/api/upload', { method: 'POST', body: form });
    const up = await upRes.json();
    if (!upRes.ok) {
      onToast(up.error || 'Upload failed.');
      return;
    }
    const saveRes = await authFetch('/api/me/profile', {
      method: 'PATCH',
      body: JSON.stringify({ avatarUrl: up.url }),
    });
    if (saveRes.ok) {
      const sd = await saveRes.json();
      onUserUpdated(sd.user);
      setProfile((p) => (p ? { ...p, avatarUrl: up.url } : p));
      onToast('Profile picture updated.');
    }
    e.target.value = '';
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/me/profile', {
      method: 'PATCH',
      body: JSON.stringify({ displayName, bio }),
    });
    const d = await res.json();
    if (res.ok) {
      onUserUpdated(d.user);
      setEditOpen(false);
      onToast('Profile updated.');
      await load();
    } else {
      onToast(d.error || 'Failed to update profile.');
    }
  };

  const openConnections = async (kind: 'followers' | 'following') => {
    const res = await authFetch(`/api/profiles/${profile.username}/connections?kind=${kind}`);
    if (res.ok) {
      const d = await res.json();
      setConnectionsModal({ kind, users: d.users ?? [] });
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-5 space-y-5">
      <div className="bg-surface border border-hairline rounded-2xl overflow-hidden">
        <div className="h-28 sm:h-36 bg-gradient-to-r from-brand-soft via-tint to-purple-100" />
        <div className="px-5 pb-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 -mt-10 mb-3">
            <div className="relative w-fit">
              <Avatar
                src={profile.avatarUrl}
                name={profile.displayName}
                size={84}
                className="ring-4 ring-surface"
              />
              {isSelf && (
                <label className="absolute bottom-0 right-0 p-1.5 rounded-full bg-brand text-white cursor-pointer border-2 border-surface">
                  <Camera className="w-3.5 h-3.5" />
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={uploadAvatar}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {isSelf ? (
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="px-4 py-2 rounded-xl border border-hairline text-sm font-semibold text-ink hover:bg-tint"
                >
                  Edit profile
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleFollow}
                    className={`px-4 py-2 rounded-xl text-sm font-semibold ${
                      followStatus
                        ? 'border border-hairline text-ink hover:bg-tint'
                        : 'bg-brand text-white hover:bg-brand-hover'
                    }`}
                  >
                    {followStatus === 'ACCEPTED'
                      ? 'Following'
                      : followStatus === 'PENDING'
                      ? 'Requested'
                      : 'Follow'}
                  </button>
                  <button
                    type="button"
                    onClick={handleMessage}
                    className="p-2 rounded-xl border border-hairline text-ink-muted hover:bg-tint"
                    aria-label="Message"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleMute}
                    className={`p-2 rounded-xl border border-hairline hover:bg-tint ${
                      isMuted ? 'text-brand bg-brand-soft' : 'text-ink-muted'
                    }`}
                    title={isMuted ? 'Unmute' : 'Mute'}
                  >
                    <VolumeX className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleBlock}
                    className={`p-2 rounded-xl border border-hairline hover:bg-tint ${
                      isBlocked ? 'text-danger bg-rose-50' : 'text-ink-muted'
                    }`}
                    title={isBlocked ? 'Unblock' : 'Block'}
                  >
                    <Ban className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h1 className="text-xl font-bold text-ink">{profile.displayName}</h1>
              {profile.isVerified && <CheckCircle2 className="w-4 h-4 text-brand" />}
              {profile.isPrivate && <Lock className="w-4 h-4 text-ink-subtle" />}
              {profile.isPremium && <span className="text-xs font-semibold text-brand">· PRO</span>}
            </div>
            <div className="text-sm text-ink-subtle">@{profile.username}</div>
            {profile.bio && <p className="text-sm text-ink-muted pt-1.5 leading-relaxed">{profile.bio}</p>}
          </div>

          <div className="flex items-center gap-5 pt-4 mt-4 border-t border-hairline text-sm">
            <div>
              <span className="font-bold text-ink tabular-nums">{profile.postCount}</span>{' '}
              <span className="text-ink-subtle">Posts</span>
            </div>
            <button type="button" onClick={() => void openConnections('followers')} className="hover:underline">
              <span className="font-bold text-ink tabular-nums">{profile.followerCount}</span>{' '}
              <span className="text-ink-subtle">Followers</span>
            </button>
            <button type="button" onClick={() => void openConnections('following')} className="hover:underline">
              <span className="font-bold text-ink tabular-nums">{profile.followingCount}</span>{' '}
              <span className="text-ink-subtle">Following</span>
            </button>
          </div>
        </div>
      </div>

      {!canSeePosts ? (
        <div className="bg-surface border border-hairline rounded-2xl p-10 text-center space-y-2">
          <Lock className="w-6 h-6 text-brand mx-auto" />
          <p className="font-semibold text-ink">This account is private</p>
          <p className="text-xs text-ink-subtle">Follow to see their photos and posts once approved.</p>
        </div>
      ) : posts.length === 0 ? (
        <div className="bg-surface border border-hairline rounded-2xl p-8 text-center text-sm text-ink-subtle">
          No posts yet.
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((p) => (
            <PostCard
              key={p.id}
              post={p}
              currentUser={currentUser}
              onNavigate={onNavigate}
              onRequireAuth={() => {}}
              onToast={onToast}
              onDeleted={(id) => setPosts((prev) => prev.filter((x) => x.id !== id))}
            />
          ))}
        </div>
      )}

      {/* Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4">
          <form onSubmit={saveEdit} className="bg-surface border border-hairline rounded-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-ink">Edit profile</h3>
              <button type="button" onClick={() => setEditOpen(false)} className="p-1 text-ink-subtle">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Display Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full border border-hairline rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-ink-muted mb-1">Bio</label>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full border border-hairline rounded-xl px-3 py-2 text-sm resize-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditOpen(false)} className="px-4 py-2 text-sm text-ink-muted">
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-brand text-white text-sm font-semibold">
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Followers/Following Modal */}
      {connectionsModal && (
        <div className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4">
          <div className="bg-surface border border-hairline rounded-2xl w-full max-w-sm p-5 space-y-3 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-ink capitalize">{connectionsModal.kind}</h3>
              <button type="button" onClick={() => setConnectionsModal(null)} className="p-1 text-ink-subtle">
                <X className="w-5 h-5" />
              </button>
            </div>
            {connectionsModal.users.length === 0 ? (
              <p className="text-xs text-ink-subtle py-4 text-center">No accounts yet.</p>
            ) : (
              connectionsModal.users.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    setConnectionsModal(null);
                    onNavigate({ view: 'profile', username: u.username });
                  }}
                  className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-tint text-left"
                >
                  <Avatar src={u.avatarUrl} name={u.displayName} size={36} />
                  <div>
                    <div className="text-sm font-semibold text-ink">{u.displayName}</div>
                    <div className="text-xs text-ink-subtle">@{u.username}</div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
