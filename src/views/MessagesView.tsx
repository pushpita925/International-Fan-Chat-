import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Image as ImageIcon, Plus, Send, Smile, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { realtimeClient } from '../lib/ws';
import { Avatar } from '../components/Avatar';
import { StickerGraphic } from '../components/StickerGraphic';
import { TranslatableText } from '../components/TranslatableText';
import {
  formatRelativeTime,
  type ChatMessage,
  type ConversationItem,
  type SelfUser,
  type StickerPack,
} from '../types';

export function MessagesView({
  currentUser,
  initialConvId,
  onToast,
}: {
  currentUser: SelfUser;
  initialConvId?: number;
  onToast: (msg: string) => void;
}) {
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeId, setActiveId] = useState<number | null>(initialConvId ?? null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [stickerPacks, setStickerPacks] = useState<StickerPack[]>([]);
  const [showStickers, setShowStickers] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [chatType, setChatType] = useState<'DIRECT' | 'GROUP'>('DIRECT');
  const [targetUser, setTargetUser] = useState('');
  const [groupTitle, setGroupTitle] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const loadConversations = async () => {
    const res = await authFetch('/api/conversations');
    if (res.ok) {
      const d = await res.json();
      setConversations(d.conversations ?? []);
    }
  };

  useEffect(() => {
    void loadConversations();
    authFetch('/api/stickers')
      .then((r) => r.json())
      .then((d) => setStickerPacks(d.packs ?? []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    const room = `conv:${activeId}`;
    realtimeClient.joinRoom(room);
    authFetch(`/api/conversations/${activeId}/messages`)
      .then((r) => r.json())
      .then((d) => setMessages(d.messages ?? []))
      .catch(() => {});

    const unsub = realtimeClient.subscribe((evt) => {
      if (evt.type === 'message:new' && evt.room === room) {
        const msg = evt.payload as ChatMessage;
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
    });
    return () => {
      realtimeClient.leaveRoom(room);
      unsub();
    };
  }, [activeId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const activeConv = conversations.find((c) => c.id === activeId) ?? null;

  const convLabel = (c: ConversationItem) => {
    if (c.type === 'GROUP') return c.title || 'Group Chat';
    const other = c.participants.find((p) => p.id !== currentUser.id);
    return other?.displayName ?? 'Direct Message';
  };

  const convAvatar = (c: ConversationItem) => {
    const other = c.participants.find((p) => p.id !== currentUser.id);
    return other?.avatarUrl ?? null;
  };

  const sendMessage = async (payload: {
    body?: string;
    stickerCode?: string;
    attachmentUrl?: string;
    attachmentType?: 'IMAGE' | 'VIDEO' | 'GIF';
  }) => {
    if (!activeId) return;
    const res = await authFetch(`/api/conversations/${activeId}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const d = await res.json();
    if (!res.ok) {
      onToast(d.error || 'Could not send message.');
      return;
    }
    const msg = d.message as ChatMessage;
    setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    setDraft('');
    setShowStickers(false);
    void loadConversations();
  };

  const uploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    const res = await authFetch('/api/upload', { method: 'POST', body: form });
    const d = await res.json();
    if (res.ok) {
      await sendMessage({ attachmentUrl: d.url, attachmentType: d.mediaType });
    } else {
      onToast(d.error || 'Upload failed.');
    }
    e.target.value = '';
  };

  const createConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    const body =
      chatType === 'DIRECT'
        ? { type: 'DIRECT', targetUsername: targetUser.trim().replace(/^@/, '') }
        : {
            type: 'GROUP',
            title: groupTitle.trim() || 'Fan Group',
            memberUsernames: targetUser
              .split(',')
              .map((u) => u.trim().replace(/^@/, ''))
              .filter(Boolean),
          };
    const res = await authFetch('/api/conversations', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    const d = await res.json();
    if (!res.ok) {
      onToast(d.error || 'Could not start chat.');
    } else {
      setNewChatOpen(false);
      setTargetUser('');
      setGroupTitle('');
      await loadConversations();
      setActiveId(d.conversation.id);
    }
  };

  return (
    <div className="max-w-6xl mx-auto md:px-4 md:py-5 h-[calc(100vh-8rem)] md:h-[calc(100vh-2.5rem)]">
      <div className="h-full bg-surface md:border md:border-hairline md:rounded-2xl overflow-hidden grid md:grid-cols-12">
        {/* Conversation List Pane */}
        <div
          className={`md:col-span-4 border-r border-hairline flex flex-col h-full ${
            activeId ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="px-4 py-3.5 border-b border-hairline flex items-center justify-between">
            <h1 className="font-bold text-base text-ink">Messages</h1>
            <button
              type="button"
              onClick={() => setNewChatOpen(true)}
              className="p-2 rounded-xl bg-brand-soft text-brand hover:bg-tint-strong"
              aria-label="New conversation"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-hairline">
            {conversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-ink-subtle space-y-2">
                <p>No direct messages yet.</p>
                <p>Try starting a chat with a fan like @mina_seoul.</p>
              </div>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveId(c.id)}
                  className={`w-full flex items-center gap-3 px-4 py-3.5 text-left hover:bg-tint transition-colors ${
                    activeId === c.id ? 'bg-brand-soft/60' : ''
                  }`}
                >
                  <Avatar src={convAvatar(c)} name={convLabel(c)} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink truncate">{convLabel(c)}</span>
                      {c.lastMessage?.createdAt && (
                        <span className="text-[11px] text-ink-subtle tabular-nums shrink-0">
                          {formatRelativeTime(c.lastMessage.createdAt)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-subtle truncate">
                      {c.lastMessage?.messageType === 'STICKER'
                        ? 'Sent a sticker'
                        : c.lastMessage?.messageType === 'MEDIA'
                        ? 'Sent an attachment'
                        : c.lastMessage?.body || 'No messages yet'}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Active Chat Pane */}
        <div
          className={`md:col-span-8 flex flex-col h-full ${
            activeId ? 'flex' : 'hidden md:flex'
          }`}
        >
          {!activeId ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-ink-subtle">
              <p className="text-sm font-semibold text-ink">Select a chat or start a new one</p>
              <p className="text-xs mt-1">Real-time messaging with instant translation and animated stickers.</p>
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-hairline flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setActiveId(null)}
                  className="md:hidden p-1.5 rounded-lg text-ink-muted hover:bg-tint"
                  aria-label="Back to inbox"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                {activeConv && (
                  <>
                    <Avatar src={convAvatar(activeConv)} name={convLabel(activeConv)} size={36} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-ink truncate">{convLabel(activeConv)}</div>
                      <div className="text-[11px] text-ink-subtle">
                        {activeConv.type === 'GROUP'
                          ? `${activeConv.participants.length} members`
                          : 'Direct message'}
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-canvas">
                {messages.map((m) => {
                  const mine = m.senderId === currentUser.id;
                  return (
                    <div key={m.id} className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
                      {!mine && <Avatar src={m.sender?.avatarUrl} name={m.sender?.displayName ?? 'Fan'} size={28} />}
                      <div
                        className={`max-w-[78%] rounded-2xl px-3.5 py-2 border ${
                          mine ? 'bg-brand text-white border-brand' : 'bg-surface text-ink border-hairline'
                        }`}
                      >
                        {m.stickerCode ? (
                          <StickerGraphic code={m.stickerCode} animated size={68} />
                        ) : m.attachmentUrl ? (
                          m.attachmentType === 'VIDEO' ? (
                            <video src={m.attachmentUrl} controls className="max-w-full max-h-60 rounded-xl" />
                          ) : (
                            <img src={m.attachmentUrl} alt="Chat attachment" className="max-w-full max-h-60 rounded-xl" />
                          )
                        ) : (
                          <TranslatableText
                            targetType="MESSAGE"
                            targetId={m.id}
                            text={m.body}
                            sourceLanguage={m.originalLanguage}
                            preferredLanguage={currentUser.preferredLanguage}
                            autoTranslate={currentUser.autoTranslateChat}
                            initialTranslation={m.translation}
                            className={mine ? 'text-white text-sm' : 'text-ink text-sm'}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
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
                              onClick={() => void sendMessage({ stickerCode: st.code })}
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

              <div className="p-3 border-t border-hairline bg-surface flex items-center gap-1.5">
                <label className="p-2.5 rounded-xl text-ink-muted hover:bg-tint hover:text-brand cursor-pointer">
                  <ImageIcon className="w-5 h-5" />
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,video/mp4"
                    onChange={uploadAttachment}
                    className="hidden"
                  />
                </label>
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
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && draft.trim()) {
                      void sendMessage({ body: draft.trim() });
                    }
                  }}
                  placeholder="Write a message…"
                  className="flex-1 border border-hairline rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-brand"
                />
                <button
                  type="button"
                  disabled={!draft.trim()}
                  onClick={() => void sendMessage({ body: draft.trim() })}
                  className="p-2.5 rounded-xl bg-brand hover:bg-brand-hover text-white disabled:opacity-40"
                  aria-label="Send"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* New Chat Modal */}
      {newChatOpen && (
        <div className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4">
          <form
            onSubmit={createConversation}
            className="bg-surface border border-hairline rounded-2xl w-full max-w-sm p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-ink">New conversation</h3>
              <button type="button" onClick={() => setNewChatOpen(false)} className="p-1 text-ink-subtle">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 bg-canvas rounded-xl border border-hairline">
              <button
                type="button"
                onClick={() => setChatType('DIRECT')}
                className={`py-1.5 rounded-lg text-xs font-semibold ${
                  chatType === 'DIRECT' ? 'bg-brand text-white' : 'text-ink-muted'
                }`}
              >
                Direct Message
              </button>
              <button
                type="button"
                onClick={() => setChatType('GROUP')}
                className={`py-1.5 rounded-lg text-xs font-semibold ${
                  chatType === 'GROUP' ? 'bg-brand text-white' : 'text-ink-muted'
                }`}
              >
                Group Chat
              </button>
            </div>
            {chatType === 'GROUP' && (
              <input
                type="text"
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                placeholder="Group name"
                className="w-full border border-hairline rounded-xl px-3 py-2 text-sm"
              />
            )}
            <input
              type="text"
              required
              value={targetUser}
              onChange={(e) => setTargetUser(e.target.value)}
              placeholder={
                chatType === 'DIRECT' ? 'Username (e.g. mina_seoul)' : 'Usernames separated by commas'
              }
              className="w-full border border-hairline rounded-xl px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-semibold"
            >
              Start chat
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
