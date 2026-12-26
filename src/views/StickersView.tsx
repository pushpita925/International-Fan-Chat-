import { useEffect, useState } from 'react';
import { Crown, Lock, Sparkles } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { StickerGraphic } from '../components/StickerGraphic';
import type { AppRoute, SelfUser, StickerPack } from '../types';

export function StickersView({
  currentUser,
  onNavigate,
  onToast,
}: {
  currentUser: SelfUser;
  onNavigate: (r: AppRoute) => void;
  onToast: (msg: string) => void;
}) {
  const [packs, setPacks] = useState<StickerPack[]>([]);

  const load = async () => {
    const res = await authFetch('/api/stickers');
    if (res.ok) {
      const d = await res.json();
      setPacks(d.packs ?? []);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const unlockPack = async (pack: StickerPack) => {
    if (pack.accessType === 'PREMIUM_ONLY' && !currentUser.isPremium) {
      onNavigate({ view: 'premium' });
      return;
    }
    const res = await authFetch('/api/stickers/unlock', {
      method: 'POST',
      body: JSON.stringify({ packId: pack.id }),
    });
    if (res.ok) {
      onToast(`${pack.title} unlocked in your chat picker!`);
      await load();
    } else {
      const d = await res.json();
      onToast(d.error || 'Could not unlock sticker pack.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-5 space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-ink">Sticker packs</h1>
          <p className="text-xs text-ink-subtle">
            Free everyday stickers and exclusive animated Premium packs for chats
          </p>
        </div>
        {!currentUser.isPremium && (
          <button
            type="button"
            onClick={() => onNavigate({ view: 'premium' })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-sm font-semibold"
          >
            <Crown className="w-4 h-4" /> Unlock all with Premium
          </button>
        )}
      </div>

      <div className="space-y-4">
        {packs.map((pack) => (
          <div key={pack.id} className="bg-surface border border-hairline rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-bold text-base text-ink">{pack.title}</h2>
                  {pack.isAnimated && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand">
                      <Sparkles className="w-3.5 h-3.5" /> Animated
                    </span>
                  )}
                </div>
                <p className="text-sm text-ink-muted mt-0.5">{pack.description}</p>
              </div>
              {pack.isUnlocked ? (
                <span className="text-xs font-semibold text-success">Unlocked</span>
              ) : (
                <button
                  type="button"
                  onClick={() => void unlockPack(pack)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand text-white text-xs font-semibold"
                >
                  <Lock className="w-3.5 h-3.5" />
                  {pack.accessType === 'PREMIUM_ONLY' ? 'Get Premium' : 'Unlock Free'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-hairline">
              {pack.stickersJson.map((st) => (
                <div
                  key={st.code}
                  className="bg-canvas border border-hairline rounded-2xl p-3 flex flex-col items-center gap-1.5"
                >
                  <StickerGraphic sticker={st} animated={pack.isAnimated} size={68} />
                  <span className="text-xs font-medium text-ink-muted text-center">{st.label}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
