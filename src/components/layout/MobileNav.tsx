'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  ListTodo,
  BarChart3,
  Users,
  User,
  Wallet,
  Target,
  Settings,
  LogOut,
  Menu,
  X,
  Shield,
  FileText,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useSettingsStore } from '@/stores/settings-store';
import { useI18n } from '@/i18n';
import styles from './MobileNav.module.css';

export function MobileNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = React.useState(false);

  const tabs = [
    { href: '/', icon: LayoutDashboard, label: t.nav.dashboard },
    { href: '/bankroll', icon: Wallet, label: t.nav.bankroll },
    { href: '/sessions', icon: ListTodo, label: t.nav.sessions },
    { href: '/social', icon: Users, label: t.nav.social },
  ];

  const menuRoutes = [
    { href: '/analytics', icon: BarChart3, label: t.nav.analytics },
    { href: '/profile', icon: User, label: t.nav.profile },
    { href: '/goals', icon: Target, label: t.nav.goals },
    { href: '/settings', icon: Settings, label: t.nav.settings },
    { href: '/privacy', icon: Shield, label: t.nav.privacy },
    { href: '/terms', icon: FileText, label: t.nav.terms },
  ];

  const isMenuRouteActive = menuRoutes.some((r) => pathname.startsWith(r.href));

  // Close menu when route changes
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMenuOpen(false);
  }, [pathname]);

  // Close menu on Escape key & lock body scroll while open
  React.useEffect(() => {
    if (!menuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    setMenuOpen(false);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    }
    useSettingsStore.getState().resetSettings();
    router.replace('/login');
  };

  return (
    <>
      {/* Mobile Menu Overlay */}
      {menuOpen && (
        <div className={styles.menuOverlay} onClick={() => setMenuOpen(false)}>
          <div
            className={styles.menuSheet}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={t.nav.menu}
          >
            <div className={styles.menuHeader}>
              <h3>{t.nav.menu}</h3>
              <button
                type="button"
                className={styles.closeBtn}
                onClick={() => setMenuOpen(false)}
                aria-label={t.common.closeModal}
              >
                <X size={20} />
              </button>
            </div>
            <div className={styles.menuLinks}>
              {menuRoutes.map((item) => {
                const isItemActive = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`${styles.menuLink} ${isItemActive ? styles.menuLinkActive : ''}`}
                  >
                    <item.icon size={20} /> <span>{item.label}</span>
                  </Link>
                );
              })}
              <button
                type="button"
                onClick={handleLogout}
                className={`${styles.menuLink} ${styles.logoutLink}`}
              >
                <LogOut size={20} /> <span>{t.nav.logout}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <nav className={styles.mobileNav}>
        {tabs.map((tab) => {
          const isActive = pathname === tab.href || (tab.href !== '/' && pathname.startsWith(tab.href));
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`${styles.tab} ${isActive ? styles.active : ''}`}
            >
              {isActive && <span className={styles.indicator} />}
              <tab.icon size={22} />
              <span className={styles.label}>{tab.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className={`${styles.tab} ${menuOpen || isMenuRouteActive ? styles.active : ''}`}
          onClick={() => setMenuOpen(!menuOpen)}
          aria-expanded={menuOpen}
          aria-label={t.nav.menu}
        >
          {(menuOpen || isMenuRouteActive) && <span className={styles.indicator} />}
          <Menu size={22} />
          <span className={styles.label}>{t.nav.menu}</span>
        </button>
      </nav>
    </>
  );
}
