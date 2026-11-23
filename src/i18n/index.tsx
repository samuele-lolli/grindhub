'use client';

/**
 * Internationalisation (i18n) provider and hook for GrindHub.
 *
 * Uses `useSyncExternalStore` so SSR and client hydration never mismatch
 * and locale switches propagate instantaneously without `setState` in `useEffect`.
 */

import React, {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useSyncExternalStore,
  ReactNode,
} from 'react';
import type { Locale } from '@/types';
import en from './en.json';
import it from './it.json';

/** The full translation dictionary shape, inferred from the English bundle. */
type Translations = typeof en;

const translations: Record<Locale, Translations> = { en, it };

export const LOCALE_STORAGE_KEY = 'grindhub-locale';
const LOCALE_EVENT = 'grindhub-locale-change';

function subscribeLocale(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(LOCALE_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(LOCALE_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

export function getStoredLocale(): Locale | null {
  if (typeof window === 'undefined') return null;
  const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
  return stored === 'en' || stored === 'it' ? stored : null;
}

function getClientLocale(): Locale {
  return getStoredLocale() ?? 'en';
}

function getServerLocale(): Locale {
  return 'en';
}

/** Clears persisted locale preference and notifies subscribers immediately. */
export function clearStoredLocale(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(LOCALE_STORAGE_KEY);
    window.dispatchEvent(new Event(LOCALE_EVENT));
  }
}

/** Returns the translation bundle for a given locale (usable outside React components, e.g. Zustand stores). */
export function getTranslations(locale: Locale = 'en'): Translations {
  return translations[locale] ?? en;
}

function resolveTranslationMessage(
  bundle: Translations,
  path: string,
  params?: Record<string, string | number>,
): string {
  const keys = path.split('.');
  let current: unknown = bundle;
  for (const key of keys) {
    if (current && typeof current === 'object' && key in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[key];
    } else {
      current = undefined;
      break;
    }
  }
  if (typeof current !== 'string') return path;
  if (!params) return current;
  return Object.entries(params).reduce(
    (str, [key, val]) => str.replaceAll(`{${key}}`, () => String(val)),
    current,
  );
}

interface I18nContextType {
  locale: Locale;
  t: Translations;
  setLocale: (locale: Locale) => void;
  formatMessage: (path: string, params?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextType | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore(subscribeLocale, getClientLocale, getServerLocale);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const setLocale = useCallback((newLocale: Locale) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, newLocale);
      window.dispatchEvent(new Event(LOCALE_EVENT));
    }
  }, []);

  const t = translations[locale];

  const formatMessage = useCallback(
    (path: string, params?: Record<string, string | number>): string =>
      resolveTranslationMessage(translations[locale], path, params),
    [locale],
  );

  return (
    <I18nContext.Provider value={{ locale, t, setLocale, formatMessage }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextType {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    return {
      locale: 'en',
      t: en,
      setLocale: () => {},
      formatMessage: (path: string, params?: Record<string, string | number>) =>
        resolveTranslationMessage(en, path, params),
    };
  }
  return ctx;
}
