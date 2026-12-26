import type { StickerDef } from '../types';

const FALLBACK_STICKERS: Record<string, StickerDef> = {
  ':ifc_heart:': { code: ':ifc_heart:', label: 'Lavender Heart', variant: 'heart', color: '#7C3AED', accent: '#DDD6FE' },
  ':ifc_wave:': { code: ':ifc_wave:', label: 'Hello Fans', variant: 'wave', color: '#6D28D9', accent: '#EDE9FE' },
  ':ifc_note:': { code: ':ifc_note:', label: 'On Repeat', variant: 'note', color: '#5B21B6', accent: '#F3E8FF' },
  ':ifc_globe:': { code: ':ifc_globe:', label: 'Global Crew', variant: 'globe', color: '#4C1D95', accent: '#E9D5FF' },
  ':ifc_crown:': { code: ':ifc_crown:', label: 'Encore Crown', variant: 'crown', color: '#6D28D9', accent: '#F5D0FE' },
  ':ifc_star:': { code: ':ifc_star:', label: 'Headliner Star', variant: 'star', color: '#7E22CE', accent: '#E9D5FF' },
  ':ifc_mic:': { code: ':ifc_mic:', label: 'Live Mic', variant: 'mic', color: '#5B21B6', accent: '#DDD6FE' },
  ':ifc_confetti:': { code: ':ifc_confetti:', label: 'Arena Confetti', variant: 'confetti', color: '#9333EA', accent: '#FAE8FF' },
  ':ifc_spark:': { code: ':ifc_spark:', label: 'Stage Pulse', variant: 'spark', color: '#6D28D9', accent: '#C4B5FD' },
  ':ifc_ticket:': { code: ':ifc_ticket:', label: 'Front Row Pass', variant: 'ticket', color: '#4C1D95', accent: '#EDE9FE' },
};

export function StickerGraphic({
  sticker,
  code,
  animated = false,
  size = 64,
}: {
  sticker?: StickerDef;
  code?: string;
  animated?: boolean;
  size?: number;
}) {
  const def = sticker ?? (code ? FALLBACK_STICKERS[code] : undefined) ?? FALLBACK_STICKERS[':ifc_heart:'];
  const animClass = animated
    ? def.variant === 'wave' || def.variant === 'mic'
      ? 'animate-sticker-wiggle'
      : def.variant === 'heart' || def.variant === 'spark'
      ? 'animate-sticker-pulse'
      : 'animate-sticker-float'
    : '';

  return (
    <div
      className={`inline-flex flex-col items-center justify-center select-none ${animClass}`}
      style={{ width: size, height: size }}
      title={def.label}
    >
      <svg viewBox="0 0 80 80" width={size} height={size} aria-label={def.label}>
        <circle cx="40" cy="40" r="34" fill={def.accent} />
        {def.variant === 'heart' && (
          <path
            d="M40 59s-19-11.2-19-25.2C21 26.8 26.2 22 32.5 22c3.5 0 6.2 1.8 7.5 4.2 1.3-2.4 4-4.2 7.5-4.2 6.3 0 11.5 4.8 11.5 11.8C59 47.8 40 59 40 59z"
            fill={def.color}
          />
        )}
        {def.variant === 'star' && (
          <path
            d="M40 16l6.7 13.7 15.1 2.2-10.9 10.6 2.6 15-13.5-7.1-13.5 7.1 2.6-15L18.2 31.9l15.1-2.2z"
            fill={def.color}
          />
        )}
        {def.variant === 'crown' && (
          <path
            d="M19 52l4-24 11 11 6-17 6 17 11-11 4 24zm2 5h38a2 2 0 010 4H21a2 2 0 010-4z"
            fill={def.color}
          />
        )}
        {def.variant === 'note' && (
          <g fill={def.color}>
            <rect x="31" y="21" width="24" height="7" rx="3" />
            <rect x="31" y="25" width="4.5" height="27" />
            <rect x="50.5" y="24" width="4.5" height="24" />
            <circle cx="28" cy="52" r="7.5" />
            <circle cx="47.5" cy="48" r="7.5" />
          </g>
        )}
        {def.variant === 'globe' && (
          <g fill="none" stroke={def.color} strokeWidth="3.5">
            <circle cx="40" cy="40" r="20" />
            <ellipse cx="40" cy="40" rx="9" ry="20" />
            <line x1="21" y1="34" x2="59" y2="34" />
            <line x1="21" y1="46" x2="59" y2="46" />
          </g>
        )}
        {def.variant === 'wave' && (
          <g fill="none" stroke={def.color} strokeWidth="4.5" strokeLinecap="round">
            <path d="M22 44c4-10 10-10 14 0s10 10 14 0 6-6 8-4" />
            <circle cx="26" cy="27" r="3.5" fill={def.color} stroke="none" />
            <circle cx="54" cy="27" r="3.5" fill={def.color} stroke="none" />
          </g>
        )}
        {def.variant === 'mic' && (
          <g fill={def.color}>
            <rect x="31" y="18" width="18" height="26" rx="9" />
            <path
              d="M24 38a16 16 0 0032 0"
              fill="none"
              stroke={def.color}
              strokeWidth="4"
              strokeLinecap="round"
            />
            <rect x="38" y="53" width="4" height="8" />
            <rect x="30" y="59" width="20" height="4" rx="2" />
          </g>
        )}
        {def.variant === 'confetti' && (
          <g>
            <polygon points="22,58 34,26 54,46" fill={def.color} />
            <circle cx="50" cy="24" r="4" fill={def.color} />
            <rect x="38" y="18" width="6" height="6" rx="1" fill="#4C1D95" transform="rotate(20 41 21)" />
            <circle cx="58" cy="36" r="3" fill="#C026D3" />
          </g>
        )}
        {def.variant === 'spark' && (
          <path
            d="M40 14c2 14 12 24 26 26-14 2-24 12-26 26-2-14-12-24-26-26 14-2 24-12 26-26z"
            fill={def.color}
          />
        )}
        {def.variant === 'ticket' && (
          <g fill={def.color}>
            <rect x="17" y="27" width="46" height="26" rx="5" />
            <circle cx="17" cy="40" r="5" fill={def.accent} />
            <circle cx="63" cy="40" r="5" fill={def.accent} />
            <line x1="30" y1="30" x2="30" y2="50" stroke={def.accent} strokeWidth="2.5" strokeDasharray="3 3" />
            <rect x="37" y="36" width="18" height="4" rx="2" fill={def.accent} />
            <rect x="37" y="43" width="12" height="3" rx="1.5" fill={def.accent} />
          </g>
        )}
      </svg>
    </div>
  );
}
