import { useState } from 'react';
import { Globe, Loader2 } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { LANGUAGE_LABELS, type TranslationData } from '../types';

export function TranslatableText({
  targetType,
  targetId,
  text,
  sourceLanguage,
  preferredLanguage,
  autoTranslate = true,
  initialTranslation,
  className = '',
}: {
  targetType: 'POST' | 'COMMENT' | 'MESSAGE';
  targetId: number;
  text: string;
  sourceLanguage: string;
  preferredLanguage: string;
  autoTranslate?: boolean;
  initialTranslation?: TranslationData | null;
  className?: string;
}) {
  const [translation, setTranslation] = useState<TranslationData | null>(initialTranslation ?? null);
  const [showOriginal, setShowOriginal] = useState(!autoTranslate);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const src = (translation?.sourceLanguage || sourceLanguage || 'en').toLowerCase().split('-')[0];
  const target = (preferredLanguage || 'en').toLowerCase().split('-')[0];
  const isDifferentLang = src !== target;
  const hasTranslation = Boolean(translation?.isTranslated && translation.translatedText !== text);

  const handleTranslate = async () => {
    if (hasTranslation) {
      setShowOriginal((prev) => !prev);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/translate', {
        method: 'POST',
        body: JSON.stringify({
          targetType,
          targetId,
          text,
          sourceLanguage: src,
          targetLanguage: target,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Translation unavailable.');
      } else {
        setTranslation(data);
        setShowOriginal(false);
      }
    } catch {
      setError('Could not translate right now.');
    } finally {
      setLoading(false);
    }
  };

  const displayed = hasTranslation && !showOriginal ? translation!.translatedText : text;

  return (
    <div>
      <p className={`whitespace-pre-wrap break-words leading-relaxed ${className}`}>{displayed}</p>
      {(isDifferentLang || hasTranslation) && (
        <div className="mt-1.5 flex items-center gap-2 text-xs text-ink-subtle">
          <button
            type="button"
            onClick={handleTranslate}
            disabled={loading}
            className="inline-flex items-center gap-1 font-medium text-brand hover:text-brand-hover whitespace-nowrap shrink-0"
          >
            {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Globe className="w-3 h-3" />}
            {hasTranslation
              ? showOriginal
                ? `Show translation (${LANGUAGE_LABELS[target] ?? target.toUpperCase()})`
                : 'Show original'
              : `Translate to ${LANGUAGE_LABELS[target] ?? target.toUpperCase()}`}
          </button>
          {hasTranslation && !showOriginal && (
            <span>· Translated from {LANGUAGE_LABELS[src] ?? src.toUpperCase()}</span>
          )}
          {error && <span className="text-danger">{error}</span>}
        </div>
      )}
    </div>
  );
}
