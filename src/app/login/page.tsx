'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Spade, Loader2, Globe, AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n';
import { useSettingsStore } from '@/stores/settings-store';
import styles from './page.module.css';

function LoginErrorBanner() {
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const hasError = Boolean(searchParams.get('error_description') || searchParams.get('error'));

  if (!hasError) return null;

  return (
    <div className={styles.errorBanner} role="alert">
      <AlertCircle size={16} className={styles.errorIcon} />
      <div>
        <strong className={styles.errorTitle}>{t.login.authErrorTitle}</strong>
        <span>{t.login.authErrorDefault}</span>
      </div>
    </div>
  );
}

/**
 * LoginPage — Google OAuth 2.0 PKCE authentication entry point.
 */
export default function LoginPage() {
  const { toast } = useToast();
  const { t, locale, setLocale } = useI18n();
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const [isLoading, setIsLoading] = useState(false);
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const [legalWarn, setLegalWarn] = useState(false);

  const toggleLocale = () => {
    const next = locale === 'it' ? 'en' : 'it';
    setLocale(next);
    updateSettings({ locale: next });
  };

  const handleGoogleLogin = async () => {
    if (!acceptedLegal) {
      setLegalWarn(true);
      toast.error(t.login.legalRequiredErr);
      return;
    }

    try {
      setLegalWarn(false);
      setIsLoading(true);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('grindhub-legal-accepted-at', new Date().toISOString());
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) throw error;
    } catch (err) {
      const e = err as Error;
      toast.error(
        process.env.NODE_ENV === 'production'
          ? t.login.authErrorDefault
          : e.message || t.login.authErrorDefault,
      );
      setIsLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <button
          type="button"
          onClick={toggleLocale}
          aria-label="Toggle language"
          className={styles.localeBtn}
        >
          <Globe size={13} />
          {locale.toUpperCase()}
        </button>

        <div className={styles.logoWrap}>
          <Spade size={42} className={styles.logo} />
          <h1>GrindHub</h1>
        </div>

        <p className={styles.subtitle}>{t.login.subtitle}</p>

        <Suspense fallback={null}>
          <LoginErrorBanner />
        </Suspense>

        <div className={`${styles.legalCheckRow} ${legalWarn ? styles.legalCheckRowWarn : ''}`}>
          <input
            id="accept-legal-checkbox"
            type="checkbox"
            checked={acceptedLegal}
            onChange={(e) => {
              setAcceptedLegal(e.target.checked);
              if (e.target.checked) setLegalWarn(false);
            }}
            className={styles.legalCheckbox}
          />
          <label htmlFor="accept-legal-checkbox" className={styles.legalCheckLabel}>
            {t.login.legalCheckboxLabel}{' '}
            <Link href="/terms">{t.login.termsLink}</Link> {t.login.andWord}{' '}
            <Link href="/privacy">{t.login.privacyLink}</Link>.
          </label>
        </div>

        <div className={styles.buttons}>
          <button
            type="button"
            className={styles.googleBtn}
            onClick={handleGoogleLogin}
            disabled={isLoading}
          >
            {isLoading ? (
              <Loader2 size={20} className={styles.spin} />
            ) : (
              <svg
                className={styles.googleIcon}
                viewBox="0 0 24 24"
                width="20"
                height="20"
                aria-hidden="true"
              >
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
            )}
            {isLoading ? t.login.signingIn : t.login.continueWithGoogle}
          </button>
        </div>

        <div className={styles.legal}>
          {t.login.responsibleGaming}
        </div>
      </div>

      <div className={styles.bgGlow} />
    </div>
  );
}
