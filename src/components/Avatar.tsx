import { useState } from 'react';
import { getInitials } from '../types';

export function Avatar({
  src,
  name,
  size = 40,
  className = '',
}: {
  src?: string | null;
  name: string;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        style={{ width: size, height: size }}
        className={`rounded-full object-cover shrink-0 bg-tint border border-hairline ${className}`}
      />
    );
  }

  return (
    <div
      style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.36)) }}
      className={`rounded-full shrink-0 bg-brand-soft text-brand font-semibold inline-flex items-center justify-center border border-hairline select-none ${className}`}
      aria-label={name}
    >
      {getInitials(name)}
    </div>
  );
}
