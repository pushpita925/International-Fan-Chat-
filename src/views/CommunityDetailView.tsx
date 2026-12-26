import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Megaphone,
  Send,
  Shield,
  Smile,
  Users,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { realtimeClient } from '../lib/ws';
import { Avatar } from '../components/Avatar';
import { PostCard } from '../components/PostCard';
import { StickerGraphic } from '../components/StickerGraphic';
import { TranslatableText } from '../components/TranslatableText';
import type {
  AppRoute,
  ChatMessage,
  CommunityInvite,
  CommunityMemberRow,
  CommunitySummary,
  PostItem,
  SelfUser,
  StickerPack,
} from '../types';

export function CommunityDetailView({
  slug,
  currentUser,
  onNavigate,
  onToast,
}: {
  slug: string;
  currentUser: SelfUser;
  onNavigate: (r: AppRoute) => void;
  onToast: (msg: string) => void;
}) {
  const [tab, setTab] = useState<'feed' | 'chat' | 'members' | 'invites'>('feed');
  const [community, setCommunity] = useState<CommunitySummary | null>(null);
  const [membership, setMembership] = useState<CommunitySummary['viewerMembership']>(null);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [members, setMembers] = useState<CommunityMemberRow[]>([]);
  const [invites, setInvites] = useState<CommunityInvite[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [stickerPacks, setStickerPacks] = useState<StickerPack[]>([]);
  const [showStickers, setShowStickers] = useState(false);
  const [loading, setLoading] = useState(true);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const loadDetail = async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/communities/${slug}`);
      if (!res.ok) {
        onToast('Community not found.');
        onNavigate({ view: 'communities' });
        return;
      }
      const d = await res.json();
      setCommunity(d.community);
      setMembership(d.viewerMembership);
      setPosts(d.posts ?? []);
      setMembers(d.members ?? []);
      setInvites(d.invites ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDetail();
    authFetch('/api/stickers')
      .then((r) => r.json())
      .then((d) => setStickerPacks(d.packs ?? []))
      .catch(() => {});
  }, [slug]);

  useEffect(() => {
    if (!community) return;
    const room = `community:${community.id}`;
    realtimeClient.joinRoom(room);

    authFetch(`/api/communities/${community.id}/chat`)
      .then((r) => r.json())
      .then((d) => setChatMessages(d.messages ?? []))
      .catch(() => {});

    const unsub = realtimeClient.subscribe((evt) => {
      if (evt.type === 'message:new' && evt.room === room) {
        const msg = evt.payload as ChatMessage;
        setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
    });

    return () => {
      realtimeClient.leaveRoom(room);
      unsub();
    };
  }, [community?.id]);

  useEffect(() => {
    if (tab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages.length, tab]);

  if (loading || !community) {
    return <div className="p-8 text-center text-sm text-ink-subtle">Loading community…</div>;
  }

  const isStaff =
    currentUser.isAdmin ||
    Boolean(membership && ['OWNER', 'ADMIN', 'MODERATOR'].includes(membership.role));
  const isMember = Boolean(membership?.isApproved && !membership?.bannedAt);

  const handleJoin = async () => {
    const res = await authFetch(`/api/communities/${community.id}/join`, {
      method: 'POST',
      body: JSON.stringify({ inviteCode: inviteCode.trim() }),
    });
    const d = await res.json();
    if (!res.ok) {
      onToast(d.error || 'Could not join community.');
    } else {
      onToast(d.membership?.isApproved ? 'Joined community!' : 'Join request sent for approval.');
      await loadDetail();
    }
  };

  const handleLeave = async () => {
    const res = await authFetch(`/api/communities/${community.id}/leave`, { method: 'POST' });
    const d = await res.json();
    if (!res.ok) {
      onToast(d.error || 'Could not leave.');
    } else {
      onToast('Left community.');
      await loadDetail();
    }
  };

  const sendChat = async (payload: { body?: string; stickerCode?: string }) => {
    const res = await authFetch(`/api/communities/${community.id}/chat`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const d = await res.json();
    if (!res.ok) {
      onToast(d.error || 'Message failed.');
      return;
    }
    const msg = d.message as ChatMessage;
    setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    setChatDraft('');
    setShowStickers(false);
  };

  const postAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!announcementDraft.trim()) return;
    const res = await authFetch(`/api/communities/${community.id}/announcements`, {
      method: 'POST',
      body: JSON.stringify({ caption: announcementDraft }),
    });
    if (res.ok) {
      setAnnouncementDraft('');
      onToast('Pinned announcement published and sent to live chat.');
      await loadDetail();
    }
  };

  const moderateMember = async (
    userId: number,
    action: 'APPROVE' | 'REJECT' | 'PROMOTE' | 'MUTE' | 'BAN' | 'UNBAN',
    role?: string
  ) => {
    const res = await authFetch(`/api/communities/${community.id}/members/${userId}/moderate`, {
      method: 'POST',
      body: JSON.stringify({ action, role }),
    });
    if (res.ok) {
      onToast('Member updated.');
      await loadDetail();
    } else {
      const d = await res.json();
      onToast(d.error || 'Action failed.');
    }
  };

  const createInvite = async () => {
    const res = await authFetch(`/api/communities/${community.id}/invites`, { method: 'POST' });
    const d = await res.json();
    if (res.ok) {
      setInvites((prev) => [d.invite, ...prev]);
      onToast(`Invite code created: ${d.invite.code}`);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-5 space-y-5">
      <button
        type="button"
        onClick={() => onNavigate({ view: 'communities' })}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-brand"
      >
        <ArrowLeft className="w-4 h-4" /> All communities
      </button>

      {/* Banner & Summary */}
      <div className="bg-surface border border-hairline rounded-2xl overflow-hidden">
        <div className="h-44 sm:h-52 w-full bg-tint relative">
          {community.bannerUrl && (
            <img src={community.bannerUrl} alt={community.name} className="w-full h-full object-cover" />
          )}
        </div>
        <div className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-ink">{community.name}</h1>
              <p className="text-xs text-ink-subtle tabular-nums mt-0.5">
                {community.memberCount.toLocaleString()} / {community.maxMembers.toLocaleString()} members
                · {community.visibility}
                {community.slowModeSeconds > 0 ? ` · ${community.slowModeSeconds}s slow mode` : ''}
                {community.isFrozen ? ' · Frozen' : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {isMember ? (
                <>
                  <button
                    type="button"
                    onClick={() => onNavigate({ view: 'create', communityId: community.id })}
                    className="px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-semibold whitespace-nowrap"
                  >
                    New post
                  </button>
                  {membership?.role !== 'OWNER' && (
                    <button
                      type="button"
                      onClick={handleLeave}
                      className="px-3.5 py-2 rounded-xl border border-hairline text-sm font-medium text-ink-muted hover:bg-tint"
                    >
                      Leave
                    </button>
                  )}
                </>
              ) : membership && !membership.isApproved ? (
                <span className="text-xs font-semibold text-brand">Approval pending</span>
              ) : (
                <div className="flex items-center gap-2">
                  {community.visibility === 'PRIVATE' && (
                    <input
                      type="text"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      placeholder="Invite code"
                      className="w-28 border border-hairline rounded-xl px-2.5 py-2 text-xs"
                    />
                  )}
                  <button
                    type="button"
                    onClick={handleJoin}
                    className="px-5 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-semibold"
                  >
                    Join
                  </button>
                </div>
              )}
            </div>
          </div>

          <p className="text-sm text-ink-muted">{community.description}</p>
          {community.rules && (
            <div className="text-xs text-ink-subtle whitespace-pre-line border-t border-hairline pt-3">
              <strong className="text-ink">Community rules:</strong> {community.rules}
            </div>
          )}

          {/* Tabs */}
          <div className="flex items-center gap-1 border-t border-hairline pt-3 overflow-x-auto">
            {(['feed', 'chat', 'members', ...(isStaff ? ['invites'] : [])] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t as typeof tab)}
                className={`px-4 py-2 rounded-xl text-sm font-semibold capitalize whitespace-nowrap shrink-0 ${
                  tab === t ? 'bg-brand-soft text-brand' : 'text-ink-muted hover:bg-tint'
                }`}
              >
                {t === 'chat' ? 'Live Chat' : t}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Feed Tab */}
      {tab === 'feed' && (
        <div className="space-y-4">
          {isStaff && (
            <form
              onSubmit={postAnnouncement}
              className="bg-surface border border-hairline rounded-2xl p-4 flex items-center gap-2"
            >
              <Megaphone className="w-4 h-4 text-brand shrink-0" />
              <input
                type="text"
                value={announcementDraft}
                onChange={(e) => setAnnouncementDraft(e.target.value)}
                placeholder="Post a pinned announcement (also broadcasts to Live Chat)…"
                className="flex-1 text-sm bg-transparent focus:outline-none"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-xl bg-brand text-white text-xs font-semibold shrink-0"
              >
                Pin
              </button>
            </form>
          )}
          {posts.length === 0 ? (
            <div className="bg-surface border border-hairline rounded-2xl p-8 text-center text-sm text-ink-subtle">
              No community posts yet.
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
      )}

      {/* Live Chat Tab */}
      {tab === 'chat' && (
        <div className="bg-surface border border-hairline rounded-2xl overflow-hidden flex flex-col h-[520px]">
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-canvas">
            {chatMessages.map((m) => (
              <div
                key={m.id}
                className={
                  m.messageType === 'SYSTEM'
                    ? 'text-center text-xs text-ink-subtle py-1'
                    : `flex items-start gap-2.5 ${m.senderId === currentUser.id ? 'flex-row-reverse' : ''}`
                }
              >
                {m.messageType === 'SYSTEM' ? (
                  <span>{m.body}</span>
                ) : (
                  <>
                    <Avatar src={m.sender?.avatarUrl} name={m.sender?.displayName ?? 'Fan'} size={32} />
                    <div
                      className={`max-w-[78%] rounded-2xl px-3.5 py-2 border ${
                        m.senderId === currentUser.id
                          ? 'bg-brand text-white border-brand'
                          : 'bg-surface text-ink border-hairline'
                      }`}
                    >
                      <div className="text-[11px] opacity-75 font-semibold mb-0.5">
                        {m.sender?.displayName}
                      </div>
                      {m.stickerCode ? (
                        <StickerGraphic code={m.stickerCode} animated size={64} />
                      ) : (
                        <TranslatableText
                          targetType="MESSAGE"
                          targetId={m.id}
                          text={m.body}
                          sourceLanguage={m.originalLanguage}
                          preferredLanguage={currentUser.preferredLanguage}
                          autoTranslate={currentUser.autoTranslateChat}
                          initialTranslation={m.translation}
                          className={m.senderId === currentUser.id ? 'text-white text-sm' : 'text-ink text-sm'}
                        />
                      )}
                    </div>
                  </>
                )}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          {showStickers && (
            <div className="border-t border-hairline bg-surface p-3 max-h-44 overflow-y-auto space-y-2">
              {stickerPacks
                .filter((p) => p.isUnlocked)
                .map((pack) => (
                  <div key={pack.id}>
                    <div className="text-[11px] font-semibold text-ink-subtle mb-1">{pack.title}</div>
                    <div className="flex flex-wrap gap-2">
                      {pack.stickersJson.map((st) => (
                        <button
                          key={st.code}
                          type="button"
                          onClick={() => void sendChat({ stickerCode: st.code })}
                          className="p-1.5 rounded-xl hover:bg-tint"
                        >
                          <StickerGraphic sticker={st} animated={pack.isAnimated} size={44} />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          )}

          <div className="p-3 border-t border-hairline bg-surface flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowStickers((s) => !s)}
              className="p-2.5 rounded-xl text-ink-muted hover:bg-tint hover:text-brand"
              aria-label="Stickers"
            >
              <Smile className="w-5 h-5" />
            </button>
            <input
              type="text"
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && chatDraft.trim()) {
                  void sendChat({ body: chatDraft.trim() });
                }
              }}
              placeholder={isMember ? 'Message the community…' : 'Join to chat live'}
              disabled={!isMember}
              className="flex-1 border border-hairline rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-brand disabled:opacity-50"
            />
            <button
              type="button"
              disabled={!isMember || !chatDraft.trim()}
              onClick={() => void sendChat({ body: chatDraft.trim() })}
              className="p-2.5 rounded-xl bg-brand hover:bg-brand-hover text-white disabled:opacity-40"
              aria-label="Send message"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Members Tab */}
      {tab === 'members' && (
        <div className="bg-surface border border-hairline rounded-2xl divide-y divide-hairline">
          {members.map((m) => (
            <div key={m.user.id} className="p-4 flex items-center justify-between gap-3 flex-wrap">
              <button
                type="button"
                onClick={() => onNavigate({ view: 'profile', username: m.user.username })}
                className="flex items-center gap-3 text-left min-w-0"
              >
                <Avatar src={m.user.avatarUrl} name={m.user.displayName} size={38} />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink truncate">{m.user.displayName}</div>
                  <div className="text-xs text-ink-subtle">
                    @{m.user.username} · {m.role}
                    {!m.isApproved && !m.bannedAt ? ' · Pending approval' : ''}
                    {m.bannedAt ? ' · Banned' : ''}
                  </div>
                </div>
              </button>

              {isStaff && m.role !== 'OWNER' && m.user.id !== currentUser.id && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {!m.isApproved && !m.bannedAt && (
                    <>
                      <button
                        type="button"
                        onClick={() => void moderateMember(m.user.id, 'APPROVE')}
                        className="px-2.5 py-1 rounded-lg bg-brand text-white text-xs font-semibold"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void moderateMember(m.user.id, 'REJECT')}
                        className="px-2.5 py-1 rounded-lg border border-hairline text-xs text-ink-muted"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {m.isApproved && !m.bannedAt && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          void moderateMember(
                            m.user.id,
                            'PROMOTE',
                            m.role === 'MODERATOR' ? 'MEMBER' : 'MODERATOR'
                          )
                        }
                        className="px-2.5 py-1 rounded-lg border border-hairline text-xs text-ink-muted hover:bg-tint inline-flex items-center gap-1"
                      >
                        <Shield className="w-3 h-3" />
                        {m.role === 'MODERATOR' ? 'Demote' : 'Make Mod'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void moderateMember(m.user.id, 'MUTE')}
                        className="px-2.5 py-1 rounded-lg border border-hairline text-xs text-ink-muted hover:bg-tint"
                      >
                        Mute 1h
                      </button>
                      <button
                        type="button"
                        onClick={() => void moderateMember(m.user.id, 'BAN')}
                        className="px-2.5 py-1 rounded-lg text-xs text-danger hover:bg-tint"
                      >
                        Ban
                      </button>
                    </>
                  )}
                  {m.bannedAt && (
                    <button
                      type="button"
                      onClick={() => void moderateMember(m.user.id, 'UNBAN')}
                      className="px-2.5 py-1 rounded-lg text-xs text-brand font-semibold hover:bg-tint"
                    >
                      Unban
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Invites Tab */}
      {tab === 'invites' && isStaff && (
        <div className="bg-surface border border-hairline rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Users className="w-4 h-4 text-brand" /> Invite codes
            </div>
            <button
              type="button"
              onClick={createInvite}
              className="px-3.5 py-2 rounded-xl bg-brand text-white text-xs font-semibold"
            >
              Generate code
            </button>
          </div>
          {invites.length === 0 ? (
            <p className="text-xs text-ink-subtle">No active invite codes yet.</p>
          ) : (
            <div className="divide-y divide-hairline">
              {invites.map((inv) => (
                <div key={inv.id} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="font-mono font-semibold text-brand">{inv.code}</span>
                  <span className="text-xs text-ink-subtle tabular-nums">
                    {inv.useCount} / {inv.maxUses ?? '∞'} uses
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
