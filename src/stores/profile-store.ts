import { create } from 'zustand';
import type { Currency, PlayerProfile } from '@/types';
import { profileService } from '@/lib/services/profile-service';
import { emitCrossTabSync, type SyncScope } from '@/lib/cross-tab-sync';
import { useBankrollStore } from './bankroll-store';

interface ProfileState {
  profile: PlayerProfile | null;
  players: PlayerProfile[]; // Other public grinders in discovery
}

interface ProfileActions {
  setupProfile: (profile: PlayerProfile | null) => void;
  updateProfile: (
    userId: string,
    updates: Partial<PlayerProfile>,
    options?: { syncAccountsCurrency?: Currency },
  ) => Promise<void>;
  setPlayers: (players: PlayerProfile[]) => void;
}

type ProfileStore = ProfileState & ProfileActions;

export const useProfileStore = create<ProfileStore>()((set) => ({
  profile: null,
  players: [],

  setupProfile: (profile) => set({ profile }),

  updateProfile: async (userId, updates, options) => {
    try {
      await profileService.updateProfile(userId, updates, options);
      const syncedCurrency = options?.syncAccountsCurrency;

      if (syncedCurrency) {
        const nowIso = new Date().toISOString();
        useBankrollStore.setState((state) => ({
          accounts: state.accounts.map((a) => ({ ...a, currency: syncedCurrency, updatedAt: nowIso })),
        }));
      }

      set((state) => {
        if (!state.profile || state.profile.id !== userId) {
          return state;
        }
        const nextDisplayCurrency =
          syncedCurrency ??
          updates.displayCurrency ??
          updates.preferences?.currency ??
          state.profile.displayCurrency;
        return {
          profile: {
            ...state.profile,
            ...updates,
            displayCurrency: nextDisplayCurrency,
          },
        };
      });

      const scopes: SyncScope[] = ['profile'];
      if (syncedCurrency) scopes.push('bankroll');
      if (updates.preferences !== undefined) scopes.push('settings');
      if (
        syncedCurrency ||
        updates.privacy !== undefined ||
        updates.isDiscoverable !== undefined ||
        updates.displayCurrency !== undefined
      ) {
        scopes.push('social');
      }
      emitCrossTabSync(userId, scopes);
    } catch (error) {
      console.error('Failed to update profile:', error);
      throw error;
    }
  },

  setPlayers: (players) => set({ players }),
}));
