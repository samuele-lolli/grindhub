import { create } from 'zustand';
import type { PlayerProfile } from '@/types';
import { profileService } from '@/lib/services/profile-service';
import { emitCrossTabSync } from '@/lib/cross-tab-sync';

interface ProfileState {
  profile: PlayerProfile | null;
  players: PlayerProfile[]; // Other public grinders in discovery
}

interface ProfileActions {
  setupProfile: (profile: PlayerProfile | null) => void;
  updateProfile: (userId: string, updates: Partial<PlayerProfile>) => Promise<void>;
  setPlayers: (players: PlayerProfile[]) => void;
}

type ProfileStore = ProfileState & ProfileActions;

export const useProfileStore = create<ProfileStore>()((set) => ({
  profile: null,
  players: [],

  setupProfile: (profile) => set({ profile }),

  updateProfile: async (userId, updates) => {
    try {
      await profileService.updateProfile(userId, updates);
      set((state) => {
        if (!state.profile || state.profile.id !== userId) {
          return state;
        }
        const nextDisplayCurrency =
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
      emitCrossTabSync(userId, ['profile']);
    } catch (error) {
      console.error('Failed to update profile:', error);
      throw error;
    }
  },

  setPlayers: (players) => set({ players }),
}));
