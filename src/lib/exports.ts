// ============================================================
// GrindHub — Unified RFC-4180 CSV Export Builders
// Shared by Sessions, Bankroll, and Settings GDPR export.
// ============================================================

import {
  downloadCsv,
  getPlatformLabel,
  getSessionProfit,
  isoToDateInput,
  sortSessionsDesc,
} from '@/lib/utils';
import type {
  BankrollAccount,
  BankrollTransaction,
  Currency,
  Locale,
  Session,
} from '@/types';

export interface CsvExportPayload {
  filename: string;
  headers: string[];
  rows: (string | number | null | undefined)[][];
}

function roundCents(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.round(num * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Builds the canonical Sessions CSV payload (`YYYY-MM-DD`, localized headers,
 * cent-rounded profit, platform labels, notes). Used by `/sessions` and `/settings`.
 */
export function buildSessionsCsvPayload(
  sessions: Session[],
  locale: Locale = 'en',
  currency: Currency = 'EUR',
): CsvExportPayload {
  const isIt = locale === 'it';
  const sorted = sortSessionsDesc(sessions);
  const todayStr = isoToDateInput(new Date().toISOString());

  const headers = isIt
    ? [
        'Data',
        'Tipo Gioco',
        'Piattaforma',
        'Eventi / Tavoli',
        `Buy-in (${currency})`,
        `Vincite (${currency})`,
        `Profitto Netto (${currency})`,
        'Durata (min)',
        'ITM (Cashes)',
        'Note',
      ]
    : [
        'Date',
        'Game Type',
        'Platform',
        'Events / Tables',
        `Buy-ins (${currency})`,
        `Cashes (${currency})`,
        `Net Profit (${currency})`,
        'Duration (min)',
        'Cashed Count',
        'Notes',
      ];

  const rows = sorted.map((s) => [
    isoToDateInput(s.date),
    'MTT',
    s.platforms.map((p) => getPlatformLabel(p, locale)).join(' / '),
    s.eventCount || 1,
    roundCents(s.totalBuyIns),
    roundCents(s.totalCashes),
    roundCents(getSessionProfit(s)),
    s.duration || 0,
    s.cashesCount || 0,
    s.notes || '',
  ]);

  return {
    filename: `grindhub-sessions-${todayStr}.csv`,
    headers,
    rows,
  };
}

/**
 * Triggers a CSV file download for the user's poker sessions.
 */
export function exportSessionsCsv(
  sessions: Session[],
  locale: Locale = 'en',
  currency: Currency = 'EUR',
): void {
  const payload = buildSessionsCsvPayload(sessions, locale, currency);
  downloadCsv(payload.filename, payload.headers, payload.rows);
}

/**
 * Builds the canonical Bankroll Ledger CSV payload across accounts and transactions.
 * Used by `/bankroll` and `/settings`.
 */
export function buildBankrollCsvPayload(
  accounts: BankrollAccount[],
  transactions: BankrollTransaction[],
  locale: Locale = 'en',
  currencyFallback: Currency = 'EUR',
): CsvExportPayload {
  const isIt = locale === 'it';
  const todayStr = isoToDateInput(new Date().toISOString());
  const accountById = new Map(accounts.map((a) => [a.id, a]));

  const txTypeLabels: Record<BankrollTransaction['type'], { en: string; it: string }> = {
    deposit: { en: 'Deposit', it: 'Deposito' },
    withdrawal: { en: 'Withdrawal', it: 'Prelievo' },
    transfer: { en: 'Transfer', it: 'Trasferimento' },
    session_result: { en: 'Session Result', it: 'Risultato Sessione' },
    adjustment: { en: 'Balance Sync / Adjustment', it: 'Sincronizzazione / Rettifica' },
  };

  const sorted = [...transactions].sort((a, b) => {
    const da = isoToDateInput(a.date);
    const db = isoToDateInput(b.date);
    if (da !== db) return db.localeCompare(da);
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });

  const headers = isIt
    ? ['Data', 'Conto', 'Categoria Conto', 'Tipo', 'Importo', 'Valuta', 'Note', 'ID Sessione']
    : ['Date', 'Account', 'Account Category', 'Type', 'Amount', 'Currency', 'Notes', 'Session ID'];

  const rows = sorted.map((tx) => {
    const acc = accountById.get(tx.accountId);
    const typeLabel =
      tx.type === 'transfer'
        ? tx.amount >= 0
          ? isIt
            ? 'Trasferimento Entrata'
            : 'Transfer In'
          : isIt
            ? 'Trasferimento Uscita'
            : 'Transfer Out'
        : txTypeLabels[tx.type]?.[isIt ? 'it' : 'en'] ?? tx.type;
    const categoryLabel =
      acc?.category === 'poker_room'
        ? 'Poker Room'
        : acc?.category === 'e_wallet'
          ? 'E-Wallet'
          : acc?.category === 'bank_account'
            ? isIt
              ? 'Conto Bancario'
              : 'Bank Account'
            : acc?.category === 'crypto'
              ? 'Crypto'
              : acc?.category === 'cash'
                ? isIt
                  ? 'Contanti'
                  : 'Cash'
                : acc?.category || '';

    return [
      isoToDateInput(tx.date),
      acc?.name || tx.accountId,
      categoryLabel,
      typeLabel,
      roundCents(tx.type === 'withdrawal' ? -Math.abs(tx.amount) : tx.amount),
      acc?.currency || currencyFallback,
      tx.notes || '',
      tx.sessionId || '',
    ];
  });

  return {
    filename: `grindhub-bankroll-ledger-${todayStr}.csv`,
    headers,
    rows,
  };
}

/**
 * Triggers a CSV file download for the user's bankroll ledger.
 */
export function exportBankrollLedgerCsv(
  accounts: BankrollAccount[],
  transactions: BankrollTransaction[],
  locale: Locale = 'en',
  currencyFallback: Currency = 'EUR',
): void {
  const payload = buildBankrollCsvPayload(accounts, transactions, locale, currencyFallback);
  downloadCsv(payload.filename, payload.headers, payload.rows);
}
