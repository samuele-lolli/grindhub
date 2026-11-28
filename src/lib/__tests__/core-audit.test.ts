import assert from 'node:assert/strict';
import test from 'node:test';

import {
  sumAccountBalances,
  formatCurrency,
  buildPlayableBankrollCurve,
  escapeCsvCell,
} from '@/lib/utils';
import { buildSessionsCsvPayload, buildBankrollCsvPayload } from '@/lib/exports';
import { evaluateGoalMetric, getGoalPresetDateRange } from '@/lib/goal-math';
import { isAllowedOrigin, sanitizeRedirectPath } from '@/lib/request-security';
import type { BankrollAccount, BankrollTransaction, Session } from '@/types';

test('sumAccountBalances uses exact integer-cent arithmetic and filters playable rooms', () => {
  const accounts: Pick<BankrollAccount, 'balance' | 'category'>[] = [
    { balance: 0.1, category: 'poker_room' },
    { balance: 0.2, category: 'poker_room' },
    { balance: 1500.55, category: 'e_wallet' },
  ];

  assert.equal(sumAccountBalances(accounts, true), 0.3);
  assert.equal(sumAccountBalances(accounts, false), 1500.85);
});

test('formatCurrency avoids negative zero and preserves non-integer cents above 1,000', () => {
  assert.equal(formatCurrency(-0.004, 'EUR'), '€0.00');
  assert.equal(formatCurrency(1234.5, 'USD', true, { locale: 'en' }), '+$1,234.50');
  assert.equal(formatCurrency(1500, 'EUR', false, { locale: 'en' }), '€1,500');
});

test('buildPlayableBankrollCurve reconstructs history and ignores future transactions', () => {
  const todayStr = new Date().toISOString().split('T')[0];
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];

  const accounts: BankrollAccount[] = [
    {
      id: 'acc-1',
      platform: 'pokerstars',
      name: 'PokerStars',
      balance: 11199,
      currency: 'EUR',
      category: 'poker_room',
      createdAt: `${yesterday}T12:00:00.000Z`,
      updatedAt: `${todayStr}T12:00:00.000Z`,
    },
  ];

  const txs: BankrollTransaction[] = [
    {
      id: 'tx-1',
      accountId: 'acc-1',
      type: 'deposit',
      amount: 1000,
      date: `${yesterday}T12:00:00.000Z`,
      notes: 'Initial Balance',
      createdAt: `${yesterday}T12:00:00.000Z`,
    },
    {
      id: 'tx-2',
      accountId: 'acc-1',
      type: 'session_result',
      amount: 200,
      date: `${todayStr}T12:00:00.000Z`,
      notes: 'Sunday grind',
      createdAt: `${todayStr}T12:00:00.000Z`,
    },
    {
      id: 'tx-future',
      accountId: 'acc-1',
      type: 'deposit',
      amount: 9999,
      date: `${tomorrow}T12:00:00.000Z`,
      notes: 'Future entry',
      createdAt: `${tomorrow}T12:00:00.000Z`,
    },
  ];

  const curve = buildPlayableBankrollCurve(accounts, txs, '7d');
  assert.ok(curve.values.length >= 2);
  assert.equal(curve.values[curve.values.length - 1], 1200);
  assert.equal(curve.values[curve.values.length - 2], 1000);
});

test('CSV escaping neutralizes formula injection without breaking signed numbers', () => {
  assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(escapeCsvCell('+SUM(A1:A2)'), `'+SUM(A1:A2)`);
  assert.equal(escapeCsvCell('-42.50'), '-42.50');
  assert.equal(escapeCsvCell(-42.5), '-42.5');

  const sampleSessions: Session[] = [
    {
      id: 's-1',
      date: '2026-11-25T12:00:00.000Z',
      platforms: ['pokerstars'],
      duration: 180,
      eventCount: 5,
      cashesCount: 2,
      totalBuyIns: 100,
      totalCashes: 255.5,
      notes: '=HYPERLINK("http://bad")',
      createdAt: '2026-11-25T18:00:00.000Z',
      updatedAt: '2026-11-25T18:00:00.000Z',
    },
  ];

  const sessionsCsv = buildSessionsCsvPayload(sampleSessions, 'it', 'EUR');
  assert.equal(sessionsCsv.headers[0], 'Data');
  assert.equal(sessionsCsv.rows[0]?.[6], 155.5);

  const ledgerCsv = buildBankrollCsvPayload([], [], 'en', 'USD');
  assert.equal(ledgerCsv.headers[0], 'Date');
});

test('evaluateGoalMetric handles startDate window, ROI sample gate, and organic bankroll growth', () => {
  const accounts: BankrollAccount[] = [
    {
      id: 'ps',
      platform: 'pokerstars',
      name: 'PS',
      balance: 1500,
      currency: 'EUR',
      category: 'poker_room',
      createdAt: '2026-11-01T12:00:00.000Z',
      updatedAt: '2026-11-25T12:00:00.000Z',
    },
  ];

  const txs: BankrollTransaction[] = [
    {
      id: 'dep',
      accountId: 'ps',
      type: 'deposit',
      amount: 500,
      date: '2026-11-10T12:00:00.000Z',
      notes: 'Reload',
      createdAt: '2026-11-10T12:00:00.000Z',
    },
    {
      id: 'tr-out',
      accountId: 'ps',
      type: 'transfer',
      amount: -200,
      date: '2026-11-14T12:00:00.000Z',
      notes: 'Cashout to wallet',
      createdAt: '2026-11-14T12:00:00.000Z',
    },
  ];

  const sessions: Session[] = [
    {
      id: 'old',
      date: '2026-10-30T12:00:00.000Z',
      platforms: ['pokerstars'],
      duration: 60,
      eventCount: 4,
      cashesCount: 1,
      totalBuyIns: 100,
      totalCashes: 300,
      notes: '',
      createdAt: '2026-10-30T12:00:00.000Z',
      updatedAt: '2026-10-30T12:00:00.000Z',
    },
    {
      id: 'in-window',
      date: '2026-11-12T12:00:00.000Z',
      platforms: ['pokerstars'],
      duration: 120,
      eventCount: 6,
      cashesCount: 2,
      totalBuyIns: 200,
      totalCashes: 400,
      notes: '',
      createdAt: '2026-11-12T12:00:00.000Z',
      updatedAt: '2026-11-12T12:00:00.000Z',
    },
  ];

  const profitRes = evaluateGoalMetric(
    {
      type: 'profit',
      startDate: '2026-11-01T12:00:00.000Z',
      createdAt: '2026-11-01T12:00:00.000Z',
      deadline: '2026-11-30T12:00:00.000Z',
      currentValue: 0,
    },
    sessions,
    accounts,
    txs,
  );
  assert.equal(profitRes.value, 200);

  const roiBelowGate = evaluateGoalMetric(
    {
      type: 'roi',
      startDate: '2026-11-01T12:00:00.000Z',
      createdAt: '2026-11-01T12:00:00.000Z',
      deadline: '2026-11-30T12:00:00.000Z',
      currentValue: 0,
    },
    sessions,
    accounts,
    txs,
  );
  assert.equal(roiBelowGate.value, 100);
  assert.equal(roiBelowGate.sampleMet, false);

  const organicBankroll = evaluateGoalMetric(
    {
      type: 'bankroll',
      startDate: '2026-11-01T12:00:00.000Z',
      createdAt: '2026-11-01T12:00:00.000Z',
      deadline: '2026-11-30T12:00:00.000Z',
      excludeDeposits: true,
      baselineValue: 1000,
      currentValue: 0,
    },
    sessions,
    accounts,
    txs,
  );
  assert.equal(organicBankroll.value, 1200);

  const monthRange = getGoalPresetDateRange('this_month', new Date('2026-11-18T12:00:00Z'));
  assert.equal(monthRange.startDateInput, '2026-11-01');
  assert.equal(monthRange.deadlineInput, '2026-11-30');
});

test('isAllowedOrigin and sanitizeRedirectPath enforce strict origin & redirect safety', () => {
  const sameLoopbackReq = new Request('http://localhost:56310/api/user/delete', {
    method: 'DELETE',
    headers: { origin: 'http://127.0.0.1:56310' },
  });
  assert.equal(isAllowedOrigin(sameLoopbackReq), true);

  const forwardedReq = new Request('http://internal:3000/api/user/delete', {
    method: 'DELETE',
    headers: {
      origin: 'https://grindhub.poker',
      'x-forwarded-host': 'grindhub.poker',
      'x-forwarded-proto': 'https',
    },
  });
  assert.equal(isAllowedOrigin(forwardedReq), true);

  const evilReq = new Request('https://grindhub.poker/api/user/delete', {
    method: 'DELETE',
    headers: { origin: 'https://evil.example.com' },
  });
  assert.equal(isAllowedOrigin(evilReq), false);

  const missingOriginReq = new Request('https://grindhub.poker/api/user/delete', {
    method: 'DELETE',
  });
  assert.equal(isAllowedOrigin(missingOriginReq), false);

  assert.equal(sanitizeRedirectPath('//evil.com', 'https://grindhub.poker'), '/');
  assert.equal(sanitizeRedirectPath('/\\evil.com', 'https://grindhub.poker'), '/');
  assert.equal(sanitizeRedirectPath('/analytics?tab=1', 'https://grindhub.poker'), '/analytics?tab=1');
});
