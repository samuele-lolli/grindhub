import { supabase } from '../supabase';
import type { Session, BankrollTransaction, Platform } from '@/types';
import { mapRawBankrollTx, sanitizeBankrollNotes } from './bankroll-service';

export interface SessionLedgerSyncEntry {
  accountId: string;
  amount: number;
  notes?: string;
}

export interface SaveSessionWithLedgerPayload {
  sessionId?: string | null;
  date: string;
  platforms: Platform[];
  duration: number;
  eventCount: number;
  cashesCount: number;
  totalBuyIns: number;
  totalCashes: number;
  notes?: string;
  /**
   * - `null` or `undefined`: leave existing session ledger entries untouched (edit) or do not sync (create)
   * - `[]`: remove all existing `session_result` rows for this session and reconcile balances
   * - `[...]`: atomically replace session ledger rows and reconcile affected accounts
   */
  syncEntries?: SessionLedgerSyncEntry[] | null;
}

export interface SaveSessionWithLedgerResult {
  session: Session;
  transactions: BankrollTransaction[];
  deletedTransactionIds: string[];
  updatedAccounts: { id: string; balance: number }[];
}

export interface DeleteSessionWithLedgerResult {
  deletedSessionId: string;
  deletedTransactionIds: string[];
  updatedAccounts: { id: string; balance: number }[];
}

function mapRawSession(d: Record<string, unknown>): Session {
  return {
    id: String(d.id),
    date: String(d.date),
    platforms: ((d.platforms as Platform[]) || []),
    duration: Number(d.duration ?? 0),
    eventCount: Number(d.event_count ?? d.eventCount ?? 0),
    cashesCount: Number(d.cashes_count ?? d.cashesCount ?? 0),
    totalBuyIns: Number(d.total_buy_ins ?? d.totalBuyIns ?? 0),
    totalCashes: Number(d.total_cashes ?? d.totalCashes ?? 0),
    notes: String(d.notes || ''),
    createdAt: String(d.created_at ?? d.createdAt ?? new Date().toISOString()),
    updatedAt: String(d.updated_at ?? d.updatedAt ?? new Date().toISOString()),
  };
}

/**
 * Service for managing user poker sessions via Supabase.
 * Session create/update/delete + bankroll ledger synchronization execute atomically
 * via `save_session_with_ledger` and `delete_session_with_ledger` PostgreSQL RPCs.
 */
export const sessionService = {
  /**
   * Retrieves all sessions for a specific user with deterministic pagination tiebreakers.
   */
  async fetchSessions(userId: string): Promise<Session[]> {
    const PAGE_SIZE = 1000;
    const allRows: Record<string, unknown>[] = [];
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from('sessions')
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

    return allRows.map(mapRawSession);
  },

  /**
   * Atomically creates or updates a session together with its optional bankroll ledger entries
   * and account balance reconciliation in one PostgreSQL transaction.
   */
  async saveSessionWithLedger(
    payload: SaveSessionWithLedgerPayload,
  ): Promise<SaveSessionWithLedgerResult> {
    const serializedSync =
      payload.syncEntries === undefined || payload.syncEntries === null
        ? null
        : payload.syncEntries.map((entry) => ({
            accountId: entry.accountId,
            amount: Math.round(entry.amount * 100) / 100,
            notes: sanitizeBankrollNotes(entry.notes) || null,
          }));

    const { data, error } = await supabase.rpc('save_session_with_ledger', {
      p_session_id: payload.sessionId ?? null,
      p_date: payload.date,
      p_platforms: payload.platforms,
      p_duration: Math.max(0, Math.round(payload.duration)),
      p_event_count: Math.max(1, Math.round(payload.eventCount)),
      p_cashes_count: Math.max(0, Math.round(payload.cashesCount)),
      p_total_buy_ins: Math.round(payload.totalBuyIns * 100) / 100,
      p_total_cashes: Math.round(payload.totalCashes * 100) / 100,
      p_notes: payload.notes?.trim() || null,
      p_sync_entries: serializedSync,
    });

    if (error) throw error;

    const raw = (data || {}) as {
      session: Record<string, unknown>;
      transactions?: Record<string, unknown>[];
      deletedTransactionIds?: string[];
      deleted_transaction_ids?: string[];
      updatedAccounts?: Array<{ id: string; balance: number }>;
      updated_accounts?: Array<{ id: string; balance: number }>;
    };

    const rawTxs = Array.isArray(raw.transactions) ? raw.transactions : [];
    const rawDeleted = raw.deletedTransactionIds ?? raw.deleted_transaction_ids ?? [];
    const rawAccounts = raw.updatedAccounts ?? raw.updated_accounts ?? [];

    return {
      session: mapRawSession(raw.session),
      transactions: rawTxs.map(mapRawBankrollTx),
      deletedTransactionIds: rawDeleted.map(String),
      updatedAccounts: rawAccounts.map((a) => ({
        id: String(a.id),
        balance: Number(a.balance),
      })),
    };
  },

  /**
   * Atomically deletes a session, removes its linked ledger transactions, and reconciles
   * all affected account balances in one PostgreSQL transaction.
   */
  async deleteSessionWithLedger(sessionId: string): Promise<DeleteSessionWithLedgerResult> {
    const { data, error } = await supabase.rpc('delete_session_with_ledger', {
      p_session_id: sessionId,
    });

    if (error) throw error;

    const raw = (data || {}) as {
      deletedSessionId?: string;
      deleted_session_id?: string;
      deletedTransactionIds?: string[];
      deleted_transaction_ids?: string[];
      updatedAccounts?: Array<{ id: string; balance: number }>;
      updated_accounts?: Array<{ id: string; balance: number }>;
    };

    const rawDeleted = raw.deletedTransactionIds ?? raw.deleted_transaction_ids ?? [];
    const rawAccounts = raw.updatedAccounts ?? raw.updated_accounts ?? [];

    return {
      deletedSessionId: String(raw.deletedSessionId ?? raw.deleted_session_id ?? sessionId),
      deletedTransactionIds: rawDeleted.map(String),
      updatedAccounts: rawAccounts.map((a) => ({
        id: String(a.id),
        balance: Number(a.balance),
      })),
    };
  },
};
