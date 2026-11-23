'use client';

/* eslint-disable @next/next/no-img-element */
import React, { useMemo, useState } from 'react';
import { getInitials, cn } from '@/lib/utils';
import styles from './Avatar.module.css';

export interface AvatarProps {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showBorder?: boolean;
}

/**
 * Generate a deterministic hue from a name string
 * so each user gets a consistent gradient color.
 */
function nameToHue(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash) % 360;
}

export function Avatar({
  name,
  src,
  size = 'md',
  showBorder = false,
}: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const safeName = name?.trim() || 'Grinder';
  const hue = useMemo(() => nameToHue(safeName), [safeName]);
  const initials = useMemo(() => getInitials(safeName), [safeName]);

  const gradientBg = {
    background: `linear-gradient(135deg, hsl(${hue}, 70%, 50%) 0%, hsl(${(hue + 40) % 360}, 70%, 60%) 100%)`,
  };

  const validSrc = Boolean(src && src.trim() && failedSrc !== src);

  return (
    <div
      className={cn(
        styles.avatar,
        styles[`size_${size}`],
        showBorder && styles.bordered
      )}
      title={safeName}
    >
      {validSrc ? (
        <img
          src={src}
          alt={safeName}
          className={styles.image}
          loading="lazy"
          onError={() => setFailedSrc(src || null)}
        />
      ) : (
        <div className={styles.fallback} style={gradientBg}>
          <span className={styles.initials}>{initials}</span>
        </div>
      )}
    </div>
  );
}
