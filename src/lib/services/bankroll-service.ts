import { format } from 'date-fns';
import { supabase } from '../supabase';
import { dateInputToIso } from '../utils';
import type {
  BankrollAccount,
  BankrollTransaction,
  Platform,
  Currency,
  BankrollCategory,
} from '@/types';

const SID_REGEX = /\s*\[sid:([a-f0-9-]+)\]/gi;
const TID_REGEX = /\[tid:([a-f0-9-]+)\]\s*/gi;

/** Strips any user-typed `[sid:...]` or `[tid:...]` metadata tags from transaction notes. */
export function sanitizeBankrollNotes(notes?: string | null): string {
  if (!notes) return '';
  return notes.replace(SID_REGEX, '').replace(TID_REGEX, '').trim();
}

export function mapRawBankrollAccount(d: Record<string, unknown>): BankrollAccount {
  return {
    id: String(d.id),
    platform: (d.platform as Platform) || 'other',
    name: String(d.name || ''),
    balance: Number(d.balance ?? 0),
    currency: (d.currency as Currency) || 'EUR',
    category: (d.category as BankrollCategory) || 'poker_room',
    createdAt: String(d.created_at ?? d.createdAt ?? new Date().toISOString()),
    updatedAt: String(d.updated_at ?? d.updatedAt ?? new Date().toISOString()),
  };
}

export function mapRawBankrollTx(d: Record<string, unknown>): BankrollTransaction {
  const colSessionId = d.session_id ?? d.sessionId;
  const colTransferGroupId = d.transfer_group_id ?? d.transferGroupId;

  return {
    id: String(d.id),
    accountId: String(d.account_id ?? d.accountId),
    type: d.type as BankrollTransaction['type'],
    amount: Number(d.amount ?? 0),
    date: String(d.date),
    notes: sanitizeBankrollNotes(d.notes as string | null | undefined),
    sessionId: colSessionId ? String(colSessionId) : undefined,
    transferGroupId: colTransferGroupId ? String(colTransferGroupId) : undefined,
    createdAt: String(d.created_at ?? d.createdAt ?? new Date().toISOString()),
  };
}

export interface CreateAccountInput {
  platform: Platform;
  name: string;
  balance: number;
  currency: Currency;
  category: BankrollCategory;
  date?: string;
}

/**
 * Service for managing user bankroll accounts and transactions via Supabase.
 * All balance and ledger mutations execute through atomic PostgreSQL `SECURITY INVOKER` RPCs.
 */
export const bankrollService = {
  async fetchAccounts(userId: string): Promise<BankrollAccount[]> {
    const PAGE_SIZE = 1000;
    const allRows: Record<string, unknown>[] = [];
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from('bankroll_accounts')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (error) throw error;
      if (!data || data.length === 0) break;

      allRows.push(...(data as Record<string, unknown>[]));
      if (data.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }

    return allRows.map(mapRawBankrollAccount);
  },

  /**
   * Atomically creates a bankroll account and optional initial balance transaction in one RPC.
   */
  async createAccount(
    account: CreateAccountInput,
  ): Promise<{ account: BankrollAccount; initialTransaction: BankrollTransaction | null }> {
    const { data, error } = await supabase.rpc('create_bankroll_account', {
      p_platform: account.platform,
      p_name: account.name,
      p_currency: account.currency,
      p_category: account.category,
      p_initial_balance: Number.isFinite(account.balance) ? account.balance : 0,
      p_date: account.date || dateInputToIso(format(new Date(), 'yyyy-MM-dd')),
    });

    if (error) throw error;

    const payload = (data || {}) as {
      account: Record<string, unknown>;
      initialTransaction?: Record<string, unknown> | null;
      initial_transaction?: Record<string, unknown> | null;
    };

    const rawTx = payload.initialTransaction ?? payload.initial_transaction ?? null;

    return {
      account: mapRawBankrollAccount(payload.account),
      initialTransaction: rawTx ? mapRawBankrollTx(rawTx) : null,
    };
  },

  /**
   * Atomically deletes a bankroll account and its linked transactions via
   * `delete_bankroll_account` RPC (respects ledger protection trigger and decouples
   * surviving counterparty transfer legs).
   */
  async deleteAccount(id: string): Promise<{
    deletedAccountId: string;
    deletedTransactionIds: string[];
    decoupledTransactionIds: string[];
  }> {
    const { data, error } = await supabase.rpc('delete_bankroll_account', {
      p_account_id: id,
    });

    if (error) throw error;

    const payload = (data || {}) as {
      deletedAccountId?: string;
      deleted_account_id?: string;
      deletedTransactionIds?: string[];
      deleted_transaction_ids?: string[];
      decoupledTransactionIds?: string[];
      decoupled_transaction_ids?: string[];
    };

    const rawDeleted = payload.deletedTransactionIds ?? payload.deleted_transaction_ids ?? [];
    const rawDecoupled = payload.decoupledTransactionIds ?? payload.decoupled_transaction_ids ?? [];

    return {
      deletedAccountId: String(payload.deletedAccountId ?? payload.deleted_account_id ?? id),
      deletedTransactionIds: rawDeleted.map(String),
      decoupledTransactionIds: rawDecoupled.map(String),
    };
  },

  /**
   * Atomically updates all user bankroll accounts' currency, `profiles.display_currency`,
   * and `user_private_config.preferences.currency` via `update_all_accounts_currency` RPC.
   */
  async updateAllAccountsCurrency(currency: Currency): Promise<void> {
    const { error } = await supabase.rpc('update_all_accounts_currency', {
      p_currency: currency,
    });

    if (error) throw error;
  },

  async fetchTransactions(userId: string): Promise<BankrollTransaction[]> {
    const PAGE_SIZE = 1000;
    const allRows: Record<string, unknown>[] = [];
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from('bankroll_transactions')
        .select('*')
        .eq('user_id', userId)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);

      if (error) throw error;
      if (!data || data.length === 0) break;

      allRows.push(...(data as Record<string, unknown>[]));
      if (data.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }

    return allRows.map(mapRawBankrollTx);
  },

  /**
   * Atomically records a single transaction and updates the account balance in one PostgreSQL RPC.
   */
  async createTransaction(
    transaction: Omit<BankrollTransaction, 'id' | 'createdAt' | 'transferGroupId'>,
  ): Promise<{ transaction: BankrollTransaction; newBalance: number }> {
    const cleanNotes = sanitizeBankrollNotes(transaction.notes);

    const { data, error } = await supabase.rpc('record_bankroll_transaction', {
      p_account_id: transaction.accountId,
      p_type: transaction.type,
      p_amount: transaction.amount,
      p_date: transaction.date,
      p_notes: cleanNotes || null,
      p_session_id: transaction.sessionId || null,
    });

    if (error) throw error;

    const payload = data as {
      transaction: Record<string, unknown>;
      newBalance?: number;
      new_balance?: number;
    };

    return {
      transaction: mapRawBankrollTx(payload.transaction),
      newBalance: Number(payload.newBalance ?? payload.new_balance ?? 0),
    };
  },

  /**
   * Atomically executes a 2-leg internal transfer (`type = 'transfer'`) linked by `transfer_group_id`
   * and updates both source and destination balances in one PostgreSQL RPC.
   */
  async transferFunds(
    fromAccountId: string,
    toAccountId: string,
    amount: number,
    date: string,
    notes?: string,
  ): Promise<{
    outTx: BankrollTransaction;
    inTx: BankrollTransaction;
    fromBalance: number;
    toBalance: number;
  }> {
    const cleanNotes = sanitizeBankrollNotes(notes);

    const { data, error } = await supabase.rpc('record_bankroll_transfer', {
      p_from_account_id: fromAccountId,
      p_to_account_id: toAccountId,
      p_amount: Math.abs(amount),
      p_date: date,
      p_notes: cleanNotes || null,
    });

    if (error) throw error;

    const payload = data as {
      outTx?: Record<string, unknown>;
      inTx?: Record<string, unknown>;
      out_tx?: Record<string, unknown>;
      in_tx?: Record<string, unknown>;
      fromBalance?: number;
      toBalance?: number;
      from_balance?: number;
      to_balance?: number;
    };

    return {
      outTx: mapRawBankrollTx((payload.outTx ?? payload.out_tx) as Record<string, unknown>),
      inTx: mapRawBankrollTx((payload.inTx ?? payload.in_tx) as Record<string, unknown>),
      fromBalance: Number(payload.fromBalance ?? payload.from_balance ?? 0),
      toBalance: Number(payload.toBalance ?? payload.to_balance ?? 0),
    };
  },

  /**
   * Atomically deletes a transaction (or both legs if it belongs to a paired transfer)
   * and reconciles affected account balances inside one PostgreSQL RPC.
   */
  async deleteTransaction(
    txId: string,
  ): Promise<{ deletedIds: string[]; updatedAccounts: { id: string; balance: number }[] }> {
    const { data, error } = await supabase.rpc('delete_bankroll_transaction', {
      p_tx_id: txId,
    });

    if (error) throw error;

    const payload = (data || {}) as {
      deletedIds?: string[];
      deleted_ids?: string[];
      updatedAccounts?: Array<{ id: string; balance: number }>;
      updated_accounts?: Array<{ id: string; balance: number }>;
    };

    const rawDeleted = payload.deletedIds ?? payload.deleted_ids ?? [txId];
    const rawUpdated = payload.updatedAccounts ?? payload.updated_accounts ?? [];

    return {
      deletedIds: rawDeleted.map(String),
      updatedAccounts: rawUpdated.map((r) => ({
        id: String(r.id),
        balance: Number(r.balance),
      })),
    };
  },

  /**
   * Atomically reconciles multiple account balances in a single Quick Sync batch RPC,
   * computing adjustment deltas against live server balances under row locks.
   */
  async syncAccountBalancesBatch(
    entries: Array<{ accountId: string; newBalance: number }>,
    dateIso: string,
    notes?: string,
  ): Promise<{
    transactions: BankrollTransaction[];
    updatedAccounts: Array<{ id: string; balance: number }>;
  }> {
    if (entries.length === 0) {
      return { transactions: [], updatedAccounts: [] };
    }

    const cleanNotes = sanitizeBankrollNotes(notes) || 'Quick sync';
    const { data, error } = await supabase.rpc('batch_sync_account_balances', {
      p_entries: entries,
      p_date: dateIso,
      p_notes: cleanNotes,
    });

    if (error) throw error;

    const payload = (data || {}) as {
      transactions?: Record<string, unknown>[];
      updatedAccounts?: Array<{ id: string; balance: number }>;
      updated_accounts?: Array<{ id: string; balance: number }>;
    };

    return {
      transactions: (payload.transactions ?? []).map(mapRawBankrollTx),
      updatedAccounts: (payload.updatedAccounts ?? payload.updated_accounts ?? []).map((a) => ({
        id: String(a.id),
        balance: Number(a.balance),
      })),
    };
  },
};
