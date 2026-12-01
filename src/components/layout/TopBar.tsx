'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Globe } from 'lucide-react';
import { useI18n } from '@/i18n';
import { useProfileStore } from '@/stores/profile-store';
import { useSettingsStore } from '@/stores/settings-store';
import { Avatar } from '@/components/ui/Avatar';
import { useToast } from '@/components/ui/Toast';
import styles from './TopBar.module.css';

export function TopBar() {
  const pathname = usePathname();
  const { t, locale, setLocale } = useI18n();
  const { toast } = useToast();
  const profile = useProfileStore((s) => s.profile);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const routeTitles: Record<string, string> = {
    '/': t.nav.dashboard,
    '/bankroll': t.nav.bankroll,
    '/sessions': t.nav.sessions,
    '/analytics': t.nav.analytics,
    '/social': t.nav.social,
    '/profile': t.nav.profile,
    '/goals': t.nav.goals,
    '/settings': t.nav.settings,
  };

  const pageTitle = routeTitles[pathname] || 'GrindHub';

  const toggleLocale = async () => {
    const prev = locale;
    const next = locale === 'en' ? 'it' : 'en';
    setLocale(next);
    try {
      await updateSettings({ locale: next });
    } catch {
      setLocale(prev);
      toast.error(t.common.error);
    }
  };

  return (
    <header className={styles.topbar}>
      <div className={styles.left}>
        <h2 className={styles.pageTitle}>{pageTitle}</h2>
      </div>
      <div className={styles.right}>
        <button
          type="button"
          className={styles.langBtn}
          onClick={toggleLocale}
          id="topbar-language"
          aria-label={t.common.toggleLanguage}
        >
          <Globe size={16} />
          <span>{locale.toUpperCase()}</span>
        </button>
        <Link
          href="/profile"
          className={styles.avatarWrap}
          title={t.nav.profile}
          aria-label={t.nav.profile}
        >
          <Avatar name={profile?.displayName || t.nav.userFallback} src={profile?.avatar} size="sm" />
        </Link>
      </div>
    </header>
  );
}
