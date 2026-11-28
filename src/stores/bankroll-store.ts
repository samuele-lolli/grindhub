// ============================================================
// GrindHub — Bankroll Store (Zustand)
// All balance & ledger mutations go through atomic PostgreSQL RPCs.
// ============================================================

import { create } from 'zustand';
import type { BankrollAccount, BankrollTransaction, Currency } from '@/types';
import { bankrollService, type CreateAccountInput } from '@/lib/services/bankroll-service';
import { sumAccountBalances } from '@/lib/utils';
import { emitCrossTabSync } from '@/lib/cross-tab-sync';
import { useProfileStore } from './profile-store';
import { useGoalsStore } from './goals-store';

interface SessionLedgerUpdatePayload {
  sessionId: string;
  insertedTransactions: BankrollTransaction[];
  deletedTransactionIds?: string[];
  updatedAccounts: { id: string; balance: number }[];
  replaceExisting?: boolean;
}

interface BankrollState {
  accounts: BankrollAccount[];
  transactions: BankrollTransaction[];
}

interface BankrollActions {
  addAccount: (account: CreateAccountInput) => Promise<BankrollAccount>;
  deleteAccount: (id: string) => Promise<void>;
  updateAllAccountsCurrency: (currency: Currency) => Promise<void>;

  addTransaction: (
    transaction: Omit<BankrollTransaction, 'id' | 'createdAt' | 'transferGroupId'>,
    options?: { skipGoalsEval?: boolean },
  ) => Promise<void>;
  deleteTransaction: (id: string, options?: { skipGoalsEval?: boolean }) => Promise<void>;

  transferFunds: (
    fromAccountId: string,
    toAccountId: string,
    amount: number,
    notes?: string,
    date?: string,
  ) => Promise<void>;

  syncAccountBalancesBatch: (
    entries: Array<{ accountId: string; newBalance: number }>,
    dateIso: string,
    notes?: string,
  ) => Promise<{ updatedCount: number }>;

  /** Synchronous ledger state sync used by `useSessionStore` after atomic session RPCs. */
  applySessionLedgerUpdate: (payload: SessionLedgerUpdatePayload) => void;

  getTotalBankroll: (excludeRealLife?: boolean) => number;

  setAccounts: (accounts: BankrollAccount[]) => void;
  setTransactions: (transactions: BankrollTransaction[]) => void;
}

type BankrollStore = BankrollState & BankrollActions;

function sortTransactionsDesc(txs: BankrollTransaction[]): BankrollTransaction[] {
  return [...txs].sort((a, b) => {
    const d = new Date(b.date).getTime() - new Date(a.date).getTime();
    if (d !== 0) return d;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });
}

export const useBankrollStore = create<BankrollStore>()((set, get) => ({
  accounts: [],
  transactions: [],

  /**
   * Atomically creates a new bankroll account and optional Initial Balance deposit
   * in one PostgreSQL RPC (`create_bankroll_account`).
   */
  addAccount: async (acc) => {
    const userId = useProfileStore.getState().profile?.id;
    if (!userId) throw new Error('User not authenticated');

    try {
      const { account: newAcc, initialTransaction } = await bankrollService.createAccount(acc);

      if (useProfileStore.getState().profile?.id !== userId) {
        return newAcc;
      }

      set((state) => ({
        accounts: [...state.accounts, newAcc],
        transactions: initialTransaction
          ? sortTransactionsDesc([initialTransaction, ...state.transactions])
          : state.transactions,
      }));

      if (initialTransaction) {
        useGoalsStore.getState().evaluateActiveGoals().catch(console.error);
      }
      emitCrossTabSync(userId, ['bankroll', 'goals']);

      return newAcc;
    } catch (error) {
      console.error('Failed to add bankroll account:', error);
      throw error;
    }
  },

  deleteAccount: async (id) => {
    const userId = useProfileStore.getState().profile?.id;
    if (!userId) throw new Error('User not authenticated');

    try {
      const { deletedTransactionIds, decoupledTransactionIds } =
        await bankrollService.deleteAccount(id);
      if (useProfileStore.getState().profile?.id !== userId) return;

      const deletedSet = new Set(deletedTransactionIds);
      const decoupledSet = new Set(decoupledTransactionIds);
      set((state) => ({
        accounts: state.accounts.filter((a) => a.id !== id),
        transactions: state.transactions
          .filter((t) => t.accountId !== id && !deletedSet.has(t.id))
          .map((t) => (decoupledSet.has(t.id) ? { ...t, transferGroupId: undefined } : t)),
      }));
      useGoalsStore.getState().evaluateActiveGoals().catch(console.error);
      emitCrossTabSync(userId, ['bankroll', 'goals']);
    } catch (error) {
      console.error('Failed to delete bankroll account:', error);
      throw error;
    }
  },

  updateAllAccountsCurrency: async (currency) => {
    const userId = useProfileStore.getState().profile?.id;
    if (!userId) return;
    try {
      await bankrollService.updateAllAccountsCurrency(currency);
      if (useProfileStore.getState().profile?.id !== userId) return;

      const nowIso = new Date().toISOString();
      set((state) => ({
        accounts: state.accounts.map((a) => ({ ...a, currency, updatedAt: nowIso })),
      }));

      const latestProfile = useProfileStore.getState().profile;
      if (latestProfile && latestProfile.id === userId) {
        useProfileStore.getState().setupProfile({
          ...latestProfile,
          displayCurrency: currency,
        });
      }
      emitCrossTabSync(userId, ['bankroll', 'profile']);
    } catch (error) {
      console.error('Failed to sync account currencies:', error);
      throw error;
    }
  },

  /**
   * Atomically records a transaction and updates the account balance in PostgreSQL.
   */
  addTransaction: async (tx, options) => {
    const userId = useProfileStore.getState().profile?.id;
    if (!userId) throw new Error('User not authenticated');

    try {
      const result = await bankrollService.createTransaction(tx);
      if (useProfileStore.getState().profile?.id !== userId) return;

      set((state) => ({
        transactions: sortTransactionsDesc([result.transaction, ...state.transactions]),
        accounts: state.accounts.map((a) =>
          a.id === tx.accountId
            ? { ...a, balance: result.newBalance, updatedAt: new Date().toISOString() }
            : a,
        ),
      }));

      if (!options?.skipGoalsEval) {
        useGoalsStore.getState().evaluateActiveGoals().catch(console.error);
        emitCrossTabSync(userId, ['bankroll', 'goals']);
      } else {
        emitCrossTabSync(userId, ['bankroll']);
      }
    } catch (error) {
      console.error('Failed to add transaction:', error);
      throw error;
    }
  },

  /**
   * Atomically deletes a transaction (or both legs of a paired transfer) and
   * reconciles affected account balances inside one PostgreSQL RPC.
   */
  deleteTransaction: async (id, options) => {
    const userId = useProfileStore.getState().profile?.id;
    if (!userId) throw new Error('User not authenticated');

    const tx = get().transactions.find((t) => t.id === id);
    if (!tx) return;

    try {
      const { deletedIds, updatedAccounts } = await bankrollService.deleteTransaction(tx.id);
      if (useProfileStore.getState().profile?.id !== userId) return;

      const deletedSet = new Set(deletedIds);
      const balanceMap = new Map(updatedAccounts.map((r) => [r.id, r.balance]));
      const nowIso = new Date().toISOString();

      set((state) => ({
        transactions: state.transactions.filter((t) => !deletedSet.has(t.id)),
        accounts: state.accounts.map((a) =>
          balanceMap.has(a.id)
            ? { ...a, balance: balanceMap.get(a.id)!, updatedAt: nowIso }
            : a,
        ),
      }));

      if (!options?.skipGoalsEval) {
        useGoalsStore.getState().evaluateActiveGoals().catch(console.error);
        emitCrossTabSync(userId, ['bankroll', 'goals']);
      } else {
        emitCrossTabSync(userId, ['bankroll']);
      }
    } catch (error) {
      console.error('Failed to delete transaction:', error);
      throw error;
    }
  },

  /**
   * Atomically transfers funds between two accounts via `record_bankroll_transfer` RPC.
   */
  transferFunds: async (fromAccountId, toAccountId, amount, notes = 'Transfer', date) => {
    const userId = useProfileStore.getState().profile?.id;
    if (!userId) throw new Error('User not authenticated');

    try {
      const txDate = date || new Date().toISOString();
      const res = await bankrollService.transferFunds(
        fromAccountId,
        toAccountId,
        amount,
        txDate,
        notes,
      );
      if (useProfileStore.getState().profile?.id !== userId) return;

      const nowIso = new Date().toISOString();

      set((state) => ({
        transactions: sortTransactionsDesc([res.inTx, res.outTx, ...state.transactions]),
        accounts: state.accounts.map((a) => {
          if (a.id === fromAccountId) return { ...a, balance: res.fromBalance, updatedAt: nowIso };
          if (a.id === toAccountId) return { ...a, balance: res.toBalance, updatedAt: nowIso };
          return a;
        }),
      }));

      useGoalsStore.getState().evaluateActiveGoals().catch(console.error);
      emitCrossTabSync(userId, ['bankroll', 'goals']);
    } catch (error) {
      console.error('Failed to transfer funds:', error);
      throw error;
    }
  },

  syncAccountBalancesBatch: async (entries, dateIso, notes) => {
    const userId = useProfileStore.getState().profile?.id;
    if (!userId) throw new Error('User not authenticated');
    if (entries.length === 0) return { updatedCount: 0 };

    try {
      const res = await bankrollService.syncAccountBalancesBatch(entries, dateIso, notes);
      if (useProfileStore.getState().profile?.id !== userId) {
        return { updatedCount: res.transactions.length };
      }

      const balanceMap = new Map(res.updatedAccounts.map((a) => [a.id, a.balance]));
      const nowIso = new Date().toISOString();

      set((state) => ({
        transactions:
          res.transactions.length > 0
            ? sortTransactionsDesc([...res.transactions, ...state.transactions])
            : state.transactions,
        accounts: state.accounts.map((a) =>
          balanceMap.has(a.id)
            ? { ...a, balance: balanceMap.get(a.id)!, updatedAt: nowIso }
            : a,
        ),
      }));

      if (res.transactions.length > 0) {
        useGoalsStore.getState().evaluateActiveGoals().catch(console.error);
        emitCrossTabSync(userId, ['bankroll', 'goals']);
      }

      return { updatedCount: res.transactions.length };
    } catch (error) {
      console.error('Failed to batch sync account balances:', error);
      throw error;
    }
  },

  applySessionLedgerUpdate: ({
    sessionId,
    insertedTransactions,
    deletedTransactionIds,
    updatedAccounts,
    replaceExisting = false,
  }) => {
    const deletedSet = new Set(deletedTransactionIds || []);
    const balanceMap = new Map(updatedAccounts.map((a) => [a.id, a.balance]));
    const nowIso = new Date().toISOString();

    set((state) => {
      const remainingTxs = state.transactions.filter((t) => {
        if (deletedSet.has(t.id)) return false;
        if (replaceExisting && t.sessionId === sessionId) return false;
        return true;
      });

      const mergedTxs =
        insertedTransactions.length > 0
          ? sortTransactionsDesc([...insertedTransactions, ...remainingTxs])
          : remainingTxs;

      return {
        transactions: mergedTxs,
        accounts:
          balanceMap.size > 0
            ? state.accounts.map((a) =>
                balanceMap.has(a.id)
                  ? { ...a, balance: balanceMap.get(a.id)!, updatedAt: nowIso }
                  : a,
              )
            : state.accounts,
      };
    });
  },

  getTotalBankroll: (excludeRealLife = true) => {
    return sumAccountBalances(get().accounts, excludeRealLife);
  },

  setAccounts: (accounts) => set({ accounts }),
  setTransactions: (transactions) => set({ transactions: sortTransactionsDesc(transactions) }),
}));
