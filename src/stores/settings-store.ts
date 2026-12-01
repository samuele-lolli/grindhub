// ============================================================
// GrindHub — Settings Store (Zustand + Persist + Supabase Sync)
// ============================================================

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AppSettings } from '@/types';
import { profileService } from '@/lib/services/profile-service';
import { emitCrossTabSync } from '@/lib/cross-tab-sync';
import { useProfileStore } from './profile-store';

export const SETTINGS_STORAGE_KEY = 'grindhub-settings';

const DEFAULT_SETTINGS: AppSettings = {
  currency: 'EUR',
  locale: 'en',
  theme: 'dark',
  defaultPlatform: 'pokerstars',
  autoShareSessions: false,
};

let remoteSyncSeq = 0;

interface SettingsState {
  settings: AppSettings;
}

interface SettingsActions {
  updateSettings: (updates: Partial<AppSettings>, options?: { syncRemote?: boolean }) => Promise<void>;
  setLocalSettingsOnly: (updates: Partial<AppSettings>) => void;
  hydrateSettings: (prefs?: Partial<AppSettings>) => void;
  resetSettings: () => void;
}

type SettingsStore = SettingsState & SettingsActions;

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set, get) => ({
      settings: { ...DEFAULT_SETTINGS },

      setLocalSettingsOnly: (updates) => {
        const nextSettings: AppSettings = { ...get().settings, ...updates };
        set({ settings: nextSettings });
      },

      updateSettings: async (updates, options) => {
        const prevSettings = get().settings;
        const nextSettings: AppSettings = { ...prevSettings, ...updates };
        set({ settings: nextSettings });

        if (options?.syncRemote === false) return;

        const profile = useProfileStore.getState().profile;
        if (profile?.id) {
          const seq = ++remoteSyncSeq;
          const targetUserId = profile.id;
          try {
            await profileService.updateProfile(targetUserId, {
              preferences: nextSettings,
              displayCurrency: nextSettings.currency,
            });
            if (seq !== remoteSyncSeq) return;
            const latestProfile = useProfileStore.getState().profile;
            if (latestProfile && latestProfile.id === targetUserId) {
              useProfileStore.getState().setupProfile({
                ...latestProfile,
                displayCurrency: nextSettings.currency,
                preferences: nextSettings,
              });
            }
            emitCrossTabSync(targetUserId, ['settings', 'profile']);
          } catch (err) {
            console.error('Failed to sync preferences to profile:', err);
            if (seq === remoteSyncSeq) {
              set({ settings: prevSettings });
            }
            throw err;
          }
        }
      },

      /**
       * Hydrates settings cleanly from server preferences by merging over `DEFAULT_SETTINGS`
       * (never over stale previous-user localStorage state).
       */
      hydrateSettings: (prefs) => {
        const cleanPrefs: Partial<AppSettings> = {};
        if (prefs) {
          if (prefs.currency === 'EUR' || prefs.currency === 'USD' || prefs.currency === 'GBP') {
            cleanPrefs.currency = prefs.currency;
          }
          if (prefs.locale === 'en' || prefs.locale === 'it') {
            cleanPrefs.locale = prefs.locale;
          }
          if (prefs.theme === 'dark') {
            cleanPrefs.theme = prefs.theme;
          }
          if (prefs.defaultPlatform) {
            cleanPrefs.defaultPlatform = prefs.defaultPlatform;
          }
          if (typeof prefs.autoShareSessions === 'boolean') {
            cleanPrefs.autoShareSessions = prefs.autoShareSessions;
          }
        }
        set({
          settings: {
            ...DEFAULT_SETTINGS,
            ...cleanPrefs,
          },
        });
      },

      resetSettings: () => {
        remoteSyncSeq++;
        set({ settings: { ...DEFAULT_SETTINGS } });
        if (typeof window !== 'undefined') {
          window.localStorage.removeItem(SETTINGS_STORAGE_KEY);
        }
      },
    }),
    {
      name: SETTINGS_STORAGE_KEY,
      partialize: (state) => ({
        settings: state.settings,
      }),
    },
  ),
);

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event: StorageEvent) => {
    if (event.key === SETTINGS_STORAGE_KEY && event.newValue) {
      void useSettingsStore.persist.rehydrate();
    }
  });
}
