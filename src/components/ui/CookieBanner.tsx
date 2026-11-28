'use client';

import React, { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useI18n } from '@/i18n';
import { useProfileStore } from '@/stores/profile-store';
import styles from './CookieBanner.module.css';

const COOKIE_STORAGE_KEY = 'grindhub-cookie-consent';
const OPEN_BANNER_EVENT = 'grindhub-open-cookie-banner';

function subscribe(callback: () => void) {
  const handleReopen = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(COOKIE_STORAGE_KEY);
    }
    callback();
  };

  window.addEventListener('storage', callback);
  window.addEventListener(OPEN_BANNER_EVENT, handleReopen);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(OPEN_BANNER_EVENT, handleReopen);
  };
}

function getSnapshot() {
  return typeof window !== 'undefined' && !localStorage.getItem(COOKIE_STORAGE_KEY);
}

function getServerSnapshot() {
  return false;
}

export function CookieBanner() {
  const { t } = useI18n();
  const pathname = usePathname();
  const profile = useProfileStore((s) => s.profile);
  const isVisible = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const isPublicOrLegalRoute =
    pathname === '/login' ||
    pathname.startsWith('/login/') ||
    pathname === '/privacy' ||
    pathname.startsWith('/privacy/') ||
    pathname === '/terms' ||
    pathname.startsWith('/terms/');
  const hasMobileNav = Boolean(profile) && !isPublicOrLegalRoute;

  const handleAccept = () => {
    localStorage.setItem(COOKIE_STORAGE_KEY, 'accepted');
    window.dispatchEvent(new Event('storage'));
  };

  if (!isVisible) return null;

  return (
    <div
      className={`${styles.banner} ${hasMobileNav ? styles.withMobileNav : ''}`}
      role="region"
      aria-label={t.cookies.title}
    >
      <div className={styles.content}>
        <h3 className={styles.title}>{t.cookies.title}</h3>
        <p className={styles.text}>
          {t.cookies.text}{' '}
          <Link href="/privacy#cookies" className={styles.link}>
            {t.cookies.privacyLink}
          </Link>
          .
        </p>
      </div>
      <div className={styles.actions}>
        <button onClick={handleAccept} className={styles.acceptBtn} type="button">
          {t.cookies.acceptAll}
        </button>
      </div>
    </div>
  );
}
