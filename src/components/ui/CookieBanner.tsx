'use client';

import React, { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useI18n } from '@/i18n';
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
  const isVisible = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const handleAccept = () => {
    localStorage.setItem(COOKIE_STORAGE_KEY, 'accepted');
    window.dispatchEvent(new Event('storage'));
  };

  const handleDecline = () => {
    localStorage.setItem(COOKIE_STORAGE_KEY, 'declined');
    window.dispatchEvent(new Event('storage'));
  };

  if (!isVisible) return null;

  return (
    <div className={styles.banner} role="region" aria-label="Cookie Consent">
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
        <button onClick={handleDecline} className={styles.declineBtn} type="button">
          {t.cookies.declineOptional}
        </button>
        <button onClick={handleAccept} className={styles.acceptBtn} type="button">
          {t.cookies.acceptAll}
        </button>
      </div>
    </div>
  );
}
