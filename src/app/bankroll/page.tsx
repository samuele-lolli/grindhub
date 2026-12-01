'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import dynamic from 'next/dynamic';
import {
  Wallet,
  Shield,
  Plus,
  ArrowUpRight,
  ArrowDownRight,
  ArrowRightLeft,
  RefreshCw,
  CreditCard,
  X,
  Building2,
  Coins,
  Cpu,
  Link2,
  Download,
  Loader2,
  Search,
} from 'lucide-react';
import { useBankrollStore } from '@/stores/bankroll-store';
import { useSessionStore } from '@/stores/session-store';
import { useSettingsStore } from '@/stores/settings-store';
import { SyncBalancesModal } from '@/components/ui/SyncBalancesModal';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n';
import { format } from 'date-fns';
import {
  formatCurrency,
  formatDate,
  getBankrollHealth,
  getProfitClass,
  platformLabels,
  getPlatformLabel,
  cn,
  isoToDateInput,
  buildPlayableBankrollCurve,
  sumAccountBalances,
} from '@/lib/utils';
import { exportBankrollLedgerCsv } from '@/lib/exports';
import { Tooltip as UITooltip } from '@/components/ui/Tooltip';
import type { Platform, BankrollCategory, TimeFilter } from '@/types';
import styles from './page.module.css';

const CHART_PERIOD_IDS: TimeFilter[] = ['7d', '30d', '90d', '1y', 'all'];
const DONUT_PALETTE = [
  '#00d2ff',
  '#9d5cff',
  '#ffb800',
  '#00e599',
  '#ff3b5c',
  '#ec4899',
  '#06b6d4',
  '#6366f1',
  '#14b8a6',
  '#f97316',
  '#84cc16',
  '#a855f7',
];

const getTodayDateInput = () => format(new Date(), 'yyyy-MM-dd');
const resolveTxIsoDate = (dateInput: string) =>
  !dateInput ? new Date().toISOString() : `${dateInput}T12:00:00.000Z`;

const Line = dynamic(() => import('react-chartjs-2').then((mod) => mod.Line), { ssr: false });
const Doughnut = dynamic(() => import('react-chartjs-2').then((mod) => mod.Doughnut), {
  ssr: false,
});

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  ArcElement,
  Tooltip,
  Legend,
  Filler,
);

const categoryIcons: Record<string, React.ReactNode> = {
  poker_room: <Coins size={16} />,
  e_wallet: <Wallet size={16} />,
  crypto: <Cpu size={16} />,
  bank_account: <Building2 size={16} />,
  cash: <CreditCard size={16} />,
};

export default function BankrollPage() {
  const { t, locale, formatMessage } = useI18n();
  const { toast } = useToast();
  const accounts = useBankrollStore((s) => s.accounts);
  const transactions = useBankrollStore((s) => s.transactions);
  const addTransaction = useBankrollStore((s) => s.addTransaction);
  const deleteTransaction = useBankrollStore((s) => s.deleteTransaction);
  const transferFunds = useBankrollStore((s) => s.transferFunds);
  const addAccount = useBankrollStore((s) => s.addAccount);
  const deleteAccount = useBankrollStore((s) => s.deleteAccount);

  const getStats = useSessionStore((s) => s.getStats);
  const sessions = useSessionStore((s) => s.sessions);
  const settings = useSettingsStore((s) => s.settings);
  const currency = settings?.currency || 'EUR';
  const stats = useMemo(() => getStats(sessions), [getStats, sessions]);

  const [mounted, setMounted] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [showTxModal, setShowTxModal] = useState(false);
  const [showAccModal, setShowAccModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [deleteAccConfirmId, setDeleteAccConfirmId] = useState<string | null>(null);
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(null);
  const [txFilter, setTxFilter] = useState<'all' | 'sessions' | 'cashflow' | 'transfers'>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [chartPeriod, setChartPeriod] = useState<TimeFilter>('all');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reversingTxId, setReversingTxId] = useState<string | null>(null);

  const [txForm, setTxForm] = useState({
    type: 'deposit' as 'deposit' | 'withdrawal',
    amount: '',
    accountId: '',
    date: getTodayDateInput(),
    notes: '',
  });
  const [accForm, setAccForm] = useState({
    platform: 'pokerstars' as Platform,
    name: 'PokerStars',
    balance: '',
    category: 'poker_room' as BankrollCategory,
  });
  const [transferForm, setTransferForm] = useState({
    fromId: '',
    toId: '',
    amount: '',
    date: getTodayDateInput(),
    notes: '',
  });

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
    const updateViewport = () => {
      setIsMobileViewport(window.innerWidth < 640);
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);

  const playableBankroll = useMemo(() => sumAccountBalances(accounts, true), [accounts]);
  const totalPortfolio = useMemo(() => sumAccountBalances(accounts, false), [accounts]);
  const hasPokerRooms = useMemo(
    () => accounts.some((a) => a.category === 'poker_room'),
    [accounts],
  );
  const health = useMemo(
    () => getBankrollHealth(playableBankroll, stats.avgBuyIn, 'mtt', hasPokerRooms),
    [playableBankroll, stats.avgBuyIn, hasPokerRooms],
  );

  // Portfolio Cashflow KPI summary (excluding internal 2-leg transfers & Initial Balance baselines)
  const cashflowKpis = useMemo(() => {
    let externalDeposits = 0;
    let realLifeCashouts = 0;
    let syncedSessionNet = 0;
    let netAdjustments = 0;

    transactions.forEach((tx) => {
      if (tx.type === 'transfer' || tx.transferGroupId) return;

      const isInitialDeposit = tx.type === 'deposit' && tx.notes === 'Initial Balance';
      if (tx.type === 'adjustment') {
        netAdjustments += tx.amount;
      } else if (tx.type === 'deposit' && !isInitialDeposit) {
        externalDeposits += Math.abs(tx.amount);
      } else if (tx.type === 'withdrawal') {
        realLifeCashouts += Math.abs(tx.amount);
      } else if (tx.type === 'session_result') {
        syncedSessionNet += tx.amount;
      }
    });

    return {
      externalDeposits: Math.round(externalDeposits * 100) / 100,
      realLifeCashouts: Math.round(realLifeCashouts * 100) / 100,
      syncedSessionNet: Math.round(syncedSessionNet * 100) / 100,
      netAdjustments: Math.round(netAdjustments * 100) / 100,
    };
  }, [transactions]);

  const healthColors: Record<string, string> = {
    healthy: 'var(--accent-green)',
    caution: 'var(--accent-gold)',
    danger: 'var(--accent-red)',
    uncalibrated: 'rgba(255, 255, 255, 0.88)',
  };
  const healthLabels: Record<string, string> = {
    healthy: t.bankroll.healthy,
    caution: t.bankroll.caution,
    danger: t.bankroll.danger,
    uncalibrated: t.bankroll.healthUncalibrated,
  };
  const healthDesc: Record<string, string> = {
    healthy: t.bankroll.healthyDesc,
    caution: t.bankroll.cautionDesc,
    danger: t.bankroll.dangerDesc,
    uncalibrated: t.bankroll.healthUncalibratedDesc,
  };

  // Handle Escape & body scroll lock for Bankroll's 3 inline modals (SyncBalancesModal handles its own via Modal.tsx)
  useEffect(() => {
    const anyInlineModalOpen = showTxModal || showAccModal || showTransferModal;
    if (!anyInlineModalOpen) return;

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        setShowTxModal(false);
        setShowAccModal(false);
        setShowTransferModal(false);
      }
    };
    const prevOverflow = document.body.style.overflow;
    window.addEventListener('keydown', handleEsc);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleEsc);
      document.body.style.overflow = prevOverflow;
    };
  }, [showTxModal, showAccModal, showTransferModal, isSubmitting]);

  // Historical Playable Bankroll Curve
  const chartData = useMemo(() => {
    const curve = buildPlayableBankrollCurve(accounts, transactions, chartPeriod, locale);

    return {
      labels: curve.labels,
      datasets: [
        {
          data: curve.values,
          borderColor: '#00e599',
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          backgroundColor: (ctx: any) => {
            const chart = ctx.chart;
            const { ctx: c, chartArea } = chart;
            if (!chartArea) return 'rgba(0,229,153,0.1)';
            const gradient = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
            gradient.addColorStop(0, 'rgba(0,229,153,0.25)');
            gradient.addColorStop(1, 'rgba(0,229,153,0)');
            return gradient;
          },
          fill: true,
          cubicInterpolationMode: 'monotone' as const,
          pointRadius: curve.labels.length <= 24 ? 3 : 0,
          pointHoverRadius: 5,
          borderWidth: 2,
        },
      ],
    };
  }, [transactions, accounts, chartPeriod, locale]);

  const positiveAccounts = useMemo(
    () => accounts.filter((a) => a.balance > 0),
    [accounts],
  );

  const donutData = useMemo(() => {
    return {
      labels: positiveAccounts.map((a) => a.name),
      datasets: [
        {
          data: positiveAccounts.map((a) => a.balance),
          backgroundColor: positiveAccounts.map((_, i) => DONUT_PALETTE[i % DONUT_PALETTE.length]),
          borderWidth: 0,
          hoverOffset: 4,
        },
      ],
    };
  }, [positiveAccounts]);

  const donutOptions = useMemo(() => {
    const totalPositive = positiveAccounts.reduce((sum, a) => sum + a.balance, 0);
    return {
      maintainAspectRatio: false,
      cutout: '65%',
      plugins: {
        legend: {
          position: (isMobileViewport ? 'bottom' : 'right') as 'bottom' | 'right',
          labels: { color: '#94a3b8', usePointStyle: true, padding: 14 },
        },
        tooltip: {
          backgroundColor: '#0c111e',
          titleColor: '#f0f6fc',
          bodyColor: '#cbd5e1',
          padding: 12,
          callbacks: {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            label: (ctx: any) => {
              const val = Number(ctx.raw || 0);
              const pct = totalPositive > 0 ? ((val / totalPositive) * 100).toFixed(1) : '0.0';
              return `${ctx.label}: ${formatCurrency(val, currency)} (${pct}%)`;
            },
          },
        },
      },
    };
  }, [positiveAccounts, isMobileViewport, currency]);

  const selectedTxAccount = useMemo(
    () => accounts.find((a) => a.id === txForm.accountId),
    [accounts, txForm.accountId],
  );
  const selectedFromAccount = useMemo(
    () => accounts.find((a) => a.id === transferForm.fromId),
    [accounts, transferForm.fromId],
  );

  const isWithdrawalEmptyZeroBalance = useMemo(() => {
    if (txForm.type !== 'withdrawal' || !selectedTxAccount) return false;
    return txForm.amount.trim() === '' && Math.round(selectedTxAccount.balance * 100) <= 0;
  }, [txForm.type, txForm.amount, selectedTxAccount]);

  const isWithdrawalOverBalance = useMemo(() => {
    if (txForm.type !== 'withdrawal' || !selectedTxAccount) return false;
    if (txForm.amount.trim() === '') return false;
    const amt = parseFloat(txForm.amount);
    if (!Number.isFinite(amt)) return false;
    return Math.round(amt * 100) > Math.round(selectedTxAccount.balance * 100);
  }, [txForm.type, txForm.amount, selectedTxAccount]);

  const isTransferEmptyZeroBalance = useMemo(() => {
    if (!selectedFromAccount) return false;
    return transferForm.amount.trim() === '' && Math.round(selectedFromAccount.balance * 100) <= 0;
  }, [transferForm.amount, selectedFromAccount]);

  const isTransferOverBalance = useMemo(() => {
    if (!selectedFromAccount) return false;
    if (transferForm.amount.trim() === '') return false;
    const amt = parseFloat(transferForm.amount);
    if (!Number.isFinite(amt)) return false;
    return Math.round(amt * 100) > Math.round(selectedFromAccount.balance * 100);
  }, [transferForm.amount, selectedFromAccount]);

  const handleAddTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const amt = Number(txForm.amount);
    const roundedCents = Number.isFinite(amt) ? Math.round(amt * 100) : 0;
    const today = getTodayDateInput();
    if (
      !txForm.accountId ||
      !Number.isFinite(amt) ||
      roundedCents <= 0 ||
      amt >= 1e12 ||
      (txForm.date && txForm.date > today) ||
      isWithdrawalOverBalance
    ) {
      toast.error(isWithdrawalOverBalance ? t.bankroll.insufficientBalance : t.bankroll.txErrorToast);
      return;
    }
    const rawNotes = txForm.notes.trim();
    const safeNotes =
      txForm.type === 'deposit' && rawNotes.toLowerCase() === 'initial balance'
        ? `${rawNotes} (Manual)`
        : rawNotes;
    setIsSubmitting(true);
    try {
      await addTransaction({
        type: txForm.type,
        amount: roundedCents / 100,
        accountId: txForm.accountId,
        date: resolveTxIsoDate(txForm.date),
        notes: safeNotes,
      });
      toast.success(
        txForm.type === 'deposit' ? t.bankroll.depositSavedToast : t.bankroll.withdrawalSavedToast,
      );
      setShowTxModal(false);
      setTxForm({
        type: 'deposit',
        amount: '',
        accountId: '',
        date: getTodayDateInput(),
        notes: '',
      });
    } catch {
      toast.error(t.bankroll.txErrorToast);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddAcc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const initialBal = Number(accForm.balance);
    if (
      accForm.balance.trim() === '' ||
      !Number.isFinite(initialBal) ||
      initialBal < 0 ||
      initialBal >= 1e12 ||
      !accForm.name.trim()
    ) {
      toast.error(t.bankroll.txErrorToast);
      return;
    }
    setIsSubmitting(true);
    try {
      const trimmedName = accForm.name.trim();
      await addAccount({
        platform: accForm.category === 'poker_room' ? accForm.platform : 'other',
        name: trimmedName,
        balance: Math.round(initialBal * 100) / 100,
        currency,
        category: accForm.category,
      });
      toast.success(formatMessage('bankroll.accountCreatedToast', { name: trimmedName }));
      setShowAccModal(false);
      setAccForm({
        platform: 'pokerstars',
        name: 'PokerStars',
        balance: '',
        category: 'poker_room',
      });
    } catch {
      toast.error(t.bankroll.txErrorToast);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    const amt = Number(transferForm.amount);
    const roundedCents = Number.isFinite(amt) ? Math.round(amt * 100) : 0;
    const today = getTodayDateInput();
    if (
      !Number.isFinite(amt) ||
      roundedCents <= 0 ||
      amt >= 1e12 ||
      !transferForm.fromId ||
      !transferForm.toId ||
      transferForm.fromId === transferForm.toId ||
      (transferForm.date && transferForm.date > today) ||
      isTransferOverBalance
    ) {
      toast.error(isTransferOverBalance ? t.bankroll.insufficientBalance : t.bankroll.txErrorToast);
      return;
    }

    setIsSubmitting(true);
    try {
      await transferFunds(
        transferForm.fromId,
        transferForm.toId,
        roundedCents / 100,
        transferForm.notes.trim() || t.bankroll.internalTransfer,
        resolveTxIsoDate(transferForm.date),
      );
      toast.success(t.bankroll.transferSavedToast);
      setShowTransferModal(false);
      setTransferForm({ fromId: '', toId: '', amount: '', date: getTodayDateInput(), notes: '' });
    } catch {
      toast.error(t.bankroll.txErrorToast);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteAcc = async (id: string, name: string) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await deleteAccount(id);
      setDeleteAccConfirmId(null);
      if (accountFilter === id) setAccountFilter('all');
      toast.info(formatMessage('bankroll.accountRemovedToast', { name }));
    } catch {
      toast.error(t.bankroll.txErrorToast);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteTx = async (id: string) => {
    if (reversingTxId) return;
    setReversingTxId(id);
    try {
      await deleteTransaction(id);
      setConfirmDeleteTxId(null);
      toast.info(t.bankroll.txReversedToast);
    } catch {
      toast.error(t.bankroll.txErrorToast);
    } finally {
      setReversingTxId(null);
    }
  };

  const [visibleTxCount, setVisibleTxCount] = useState(12);
  const allSortedTransactions = useMemo(
    () =>
      [...transactions].sort((a, b) => {
        const d = new Date(b.date).getTime() - new Date(a.date).getTime();
        return d !== 0
          ? d
          : new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }),
    [transactions],
  );

  const sortedTx = useMemo(() => {
    const accountNameById = new Map(accounts.map((a) => [a.id, a.name]));
    const q = ledgerSearch.trim().toLowerCase();

    return allSortedTransactions.filter((tx) => {
      if (accountFilter !== 'all' && tx.accountId !== accountFilter) return false;
      const isTransfer = tx.type === 'transfer' || Boolean(tx.transferGroupId);
      const isAdjustment = tx.type === 'adjustment';
      if (txFilter === 'transfers' && !isTransfer) return false;
      if (txFilter === 'sessions' && tx.type !== 'session_result') return false;
      if (
        txFilter === 'cashflow' &&
        (isTransfer || (tx.type !== 'deposit' && tx.type !== 'withdrawal' && !isAdjustment))
      ) {
        return false;
      }

      if (q) {
        const accName = (accountNameById.get(tx.accountId) || t.bankroll.accountFallback).toLowerCase();
        const notes = (tx.notes || '').toLowerCase();
        const rawDate = isoToDateInput(tx.date).toLowerCase();
        const isInitialDeposit = tx.type === 'deposit' && tx.notes === 'Initial Balance';
        let txLabel = t.bankroll.sessionResultLabel;
        if (isInitialDeposit) txLabel = t.bankroll.initialBalanceLabel;
        else if (isAdjustment) txLabel = t.bankroll.quickSyncAdjLabel;
        else if (tx.type === 'deposit') txLabel = t.bankroll.depositLabel;
        else if (tx.type === 'withdrawal') txLabel = t.bankroll.withdrawalLabel;
        if (isTransfer) txLabel = t.bankroll.transferLabel;

        if (
          !accName.includes(q) &&
          !notes.includes(q) &&
          !rawDate.includes(q) &&
          !tx.type.toLowerCase().includes(q) &&
          !txLabel.toLowerCase().includes(q) &&
          !formatDate(tx.date, locale).toLowerCase().includes(q)
        ) {
          return false;
        }
      }

      return true;
    });
  }, [allSortedTransactions, accounts, txFilter, accountFilter, ledgerSearch, locale, t.bankroll]);

  const visibleTx = useMemo(() => sortedTx.slice(0, visibleTxCount), [sortedTx, visibleTxCount]);

  const handleExportLedgerCsv = useCallback(() => {
    exportBankrollLedgerCsv(accounts, sortedTx, locale, currency);
    toast.success(t.bankroll.exportedToast);
  }, [sortedTx, accounts, locale, currency, toast, t.bankroll.exportedToast]);

  const chartOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0c111e',
          titleColor: '#f0f6fc',
          bodyColor: '#8b9bb4',
          padding: 12,
          displayColors: false,
          callbacks: {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            label: (ctx: any) => formatCurrency(Number(ctx.raw || 0), currency),
          },
        },
      },
      scales: {
        x: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#64748b', maxTicksLimit: 12, maxRotation: 45 },
        },
        y: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: {
            color: '#64748b',
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            callback: (v: any) => {
              const num = Number(v || 0);
              return formatCurrency(num, currency, false, {
                showDecimals: Number.isInteger(num) ? false : undefined,
              });
            },
          },
        },
      },
    }),
    [currency],
  );

  return (
    <>
      <div className="page-container">
        <div className="page-header">
          <h1 className="page-title">{t.bankroll.title}</h1>
        </div>

        <div className={styles.heroGrid}>
          <div className={styles.heroCard}>
            <div className={styles.heroTop}>
              <span className={styles.heroLabel}>{t.bankroll.playableBankroll}</span>
              <span
                className={styles.healthBadge}
                style={{ color: healthColors[health], borderColor: healthColors[health] }}
              >
                <Shield size={14} /> {healthLabels[health]}
              </span>
            </div>
            <div className={styles.heroValueWrap}>
              <span className={styles.heroValue}>{formatCurrency(playableBankroll, currency)}</span>
              <span className={styles.heroSubValue}>
                {t.bankroll.totalPortfolioSub}: {formatCurrency(totalPortfolio, currency)}
              </span>
            </div>
            <p className={styles.healthDesc}>{healthDesc[health]}</p>

            {/* Portfolio Cashflow KPI Summary (High-contrast container) */}
            <div className={styles.cashflowStrip}>
              <span className={styles.cashflowStripTitle}>{t.bankroll.portfolioCashflow}</span>
              <div className={styles.cashflowGrid}>
                <div>
                  <span className={styles.cashflowLabel}>{t.bankroll.externalDepositsKpi}</span>
                  <span className={styles.cashflowValue}>
                    {formatCurrency(cashflowKpis.externalDeposits, currency)}
                  </span>
                </div>
                <div>
                  <span className={styles.cashflowLabel}>{t.bankroll.realLifeCashoutsKpi}</span>
                  <span className={styles.cashflowValue} style={{ color: 'var(--accent-gold-light)' }}>
                    {formatCurrency(cashflowKpis.realLifeCashouts, currency)}
                  </span>
                </div>
                <div>
                  <span className={styles.cashflowLabel}>{t.bankroll.netGamingProfitKpi}</span>
                  <span
                    className={styles.cashflowValue}
                    style={{
                      color:
                        cashflowKpis.syncedSessionNet > 0
                          ? 'var(--accent-green-light)'
                          : cashflowKpis.syncedSessionNet < 0
                            ? 'var(--accent-red-light)'
                            : '#ffffff',
                    }}
                  >
                    {formatCurrency(cashflowKpis.syncedSessionNet, currency, true)}
                  </span>
                </div>
                <div>
                  <span className={styles.cashflowLabel}>{t.bankroll.netAdjustmentsKpi}</span>
                  <span
                    className={styles.cashflowValue}
                    style={{
                      color:
                        cashflowKpis.netAdjustments > 0
                          ? 'var(--accent-green-light)'
                          : cashflowKpis.netAdjustments < 0
                            ? 'var(--accent-red-light)'
                            : 'rgba(255,255,255,0.85)',
                    }}
                  >
                    {formatCurrency(cashflowKpis.netAdjustments, currency, true)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className={styles.actionsCard}>
            <div className={styles.actionsHeader}>
              <h3 className={styles.actionsTitle}>{t.bankroll.quickActions}</h3>
              <UITooltip content={t.tooltips.quickSync} position="left" />
            </div>
            <div className={styles.actionsGrid}>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => setShowSyncModal(true)}
              >
                <div className={cn(styles.actionIcon, styles.iconPurple)}>
                  <RefreshCw size={20} />
                </div>
                <span>{t.bankroll.quickSync}</span>
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => {
                  if (accounts.length === 0) {
                    toast.info(t.bankroll.createAccountFirstToast);
                    setAccForm({
                      platform: 'pokerstars',
                      name: 'PokerStars',
                      balance: '',
                      category: 'poker_room',
                    });
                    setShowAccModal(true);
                    return;
                  }
                  setTxForm({
                    type: 'deposit',
                    amount: '',
                    accountId: accounts[0]?.id || '',
                    date: getTodayDateInput(),
                    notes: '',
                  });
                  setShowTxModal(true);
                }}
              >
                <div className={cn(styles.actionIcon, styles.iconGreen)}>
                  <ArrowDownRight size={20} />
                </div>
                <span>{t.bankroll.deposit}</span>
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => {
                  if (accounts.length === 0) {
                    toast.info(t.bankroll.createAccountFirstToast);
                    setAccForm({
                      platform: 'pokerstars',
                      name: 'PokerStars',
                      balance: '',
                      category: 'poker_room',
                    });
                    setShowAccModal(true);
                    return;
                  }
                  const defaultFundedAcc = accounts.find((a) => a.balance > 0) || accounts[0];
                  setTxForm({
                    type: 'withdrawal',
                    amount: '',
                    accountId: defaultFundedAcc?.id || '',
                    date: getTodayDateInput(),
                    notes: '',
                  });
                  setShowTxModal(true);
                }}
              >
                <div className={cn(styles.actionIcon, styles.iconRed)}>
                  <ArrowUpRight size={20} />
                </div>
                <span>{t.bankroll.withdrawal}</span>
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => {
                  if (accounts.length < 2) {
                    toast.info(t.bankroll.needTwoAccountsToast);
                    return;
                  }
                  const defaultFromAcc = accounts.find((a) => a.balance > 0) || accounts[0];
                  const defaultToAcc =
                    accounts.find((a) => a.id !== defaultFromAcc?.id) || accounts[1];
                  setTransferForm({
                    fromId: defaultFromAcc?.id || '',
                    toId: defaultToAcc?.id || '',
                    amount: '',
                    date: getTodayDateInput(),
                    notes: '',
                  });
                  setShowTransferModal(true);
                }}
              >
                <div className={cn(styles.actionIcon, styles.iconBlue)}>
                  <ArrowRightLeft size={20} />
                </div>
                <span>{t.bankroll.transfer}</span>
              </button>
              <button
                type="button"
                className={styles.actionBtn}
                onClick={() => {
                  setAccForm({
                    platform: 'pokerstars',
                    name: 'PokerStars',
                    balance: '',
                    category: 'poker_room',
                  });
                  setShowAccModal(true);
                }}
              >
                <div className={cn(styles.actionIcon, styles.iconGold)}>
                  <Plus size={20} />
                </div>
                <span>{t.bankroll.newAccount}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Accounts Grid */}
        <h2 className={styles.sectionTitle} style={{ marginTop: '2rem', marginBottom: '1rem' }}>
          {t.bankroll.portfoliosAccounts}
        </h2>
        {accounts.length === 0 ? (
          <div className={styles.emptyAccountsCard}>
            <p>{t.bankroll.emptyAccounts}</p>
            <button
              type="button"
              className={styles.saveBtn}
              onClick={() => {
                setAccForm({
                  platform: 'pokerstars',
                  name: 'PokerStars',
                  balance: '',
                  category: 'poker_room',
                });
                setShowAccModal(true);
              }}
            >
              <Plus size={16} /> {t.bankroll.newAccount}
            </button>
          </div>
        ) : (
          <div className={styles.accountsGrid}>
            {accounts.map((acc) => {
              const normalizedCategory =
                (acc.category as string) === 'wallet' ? 'e_wallet' : acc.category || 'poker_room';
              const iconCategory = categoryIcons[normalizedCategory as string]
                ? normalizedCategory
                : 'poker_room';
              const catLabel =
                normalizedCategory === 'poker_room'
                  ? `${t.bankroll.pokerRoomCat} · ${getPlatformLabel(acc.platform, locale)}`
                  : normalizedCategory === 'e_wallet'
                    ? t.bankroll.eWalletCat
                    : normalizedCategory === 'bank_account'
                      ? t.bankroll.bankAccountCat
                      : normalizedCategory === 'crypto'
                        ? t.bankroll.cryptoCat
                        : t.bankroll.cashCat;
              const isConfirmingDelete = deleteAccConfirmId === acc.id;

              return (
                <div key={acc.id} className={styles.accountCard}>
                  <div className={styles.accTop}>
                    <div
                      className={cn(
                        styles.accIconWrap,
                        iconCategory === 'poker_room'
                          ? styles.cblue
                          : iconCategory === 'e_wallet'
                            ? styles.cgreen
                            : styles.cgold,
                      )}
                    >
                      {categoryIcons[iconCategory as string]}
                    </div>
                    {isConfirmingDelete ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => handleDeleteAcc(acc.id, acc.name)}
                          title={t.common.confirm}
                          className={styles.confirmYesBtn}
                        >
                          ✓
                        </button>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => setDeleteAccConfirmId(null)}
                          title={t.common.cancel}
                          className={styles.confirmNoBtn}
                        >
                          ✕
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={styles.deleteAccBtn}
                        onClick={() => setDeleteAccConfirmId(acc.id)}
                        title={t.bankroll.deleteAccWarn}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  <div className={styles.accName}>{acc.name}</div>
                  <div className={styles.accCatLabel}>{catLabel}</div>
                  <div className={styles.accBalance}>
                    {formatCurrency(acc.balance, acc.currency || currency)}
                  </div>
                  {isConfirmingDelete && (
                    <div className={styles.deleteAccWarning}>{t.bankroll.deleteAccWarn}</div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Main Grid */}
        <div className={styles.mainGrid}>
          <div className={styles.chartsCol}>
            <div className={styles.card}>
              <div className={styles.cardHeader} style={{ flexWrap: 'wrap', gap: '8px' }}>
                <h3 className={styles.cardTitle}>{t.bankroll.playableHistory}</h3>
                <div className={styles.timeFilters}>
                  {CHART_PERIOD_IDS.map((period) => (
                    <button
                      key={period}
                      type="button"
                      className={cn(
                        styles.filterBtn,
                        chartPeriod === period && styles.activeFilter,
                      )}
                      onClick={() => setChartPeriod(period)}
                    >
                      {t.time[period]}
                    </button>
                  ))}
                </div>
              </div>
              <div className={styles.chartWrap}>
                {chartData.datasets[0].data.length > 0 ? (
                  <Line data={chartData} options={chartOptions} />
                ) : (
                  <div className={styles.emptyState}>{t.bankroll.emptyHistoryChart}</div>
                )}
              </div>
            </div>
          </div>

          <div className={styles.sideCol}>
            <div className={styles.card}>
              <h3 className={styles.cardTitle}>{t.bankroll.portfolioAllocation}</h3>
              <div className={styles.donutWrap}>
                {positiveAccounts.length > 0 ? (
                  <Doughnut data={donutData} options={donutOptions} />
                ) : (
                  <div className={styles.emptyState}>{t.bankroll.noFunds}</div>
                )}
              </div>
            </div>

            <div className={styles.card}>
              <div
                className={styles.cardHeader}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <h3 className={styles.cardTitle}>
                    {t.bankroll.recentTransactions} ({sortedTx.length})
                  </h3>
                  {sortedTx.length > 0 && (
                    <button
                      type="button"
                      onClick={handleExportLedgerCsv}
                      className={styles.exportCsvBtn}
                    >
                      <Download size={12} /> {t.bankroll.exportCsv}
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center' }}>
                  {accounts.length > 1 && (
                    <select
                      value={accountFilter}
                      onChange={(e) => {
                        setAccountFilter(e.target.value);
                        setVisibleTxCount(12);
                      }}
                      className={styles.ledgerSelect}
                      style={{
                        padding: '6px 10px',
                        minHeight: '36px',
                        fontSize: '13px',
                        borderRadius: '4px',
                        background: 'var(--bg-tertiary)',
                        color: 'var(--text-secondary)',
                        border: '1px solid var(--border-primary)',
                        width: 'auto',
                      }}
                    >
                      <option value="all">{t.bankroll.allAccountsFilter}</option>
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {(
                    [
                      { id: 'all', label: t.bankroll.allFilter },
                      { id: 'sessions', label: t.bankroll.sessionsFilter },
                      { id: 'cashflow', label: t.bankroll.cashflowFilter },
                      { id: 'transfers', label: t.bankroll.transfersFilter },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setTxFilter(f.id);
                        setVisibleTxCount(12);
                      }}
                      style={{
                        padding: '6px 10px',
                        minHeight: '36px',
                        fontSize: '12px',
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 600,
                        borderRadius: '4px',
                        background:
                          txFilter === f.id ? 'var(--accent-blue-bg)' : 'var(--bg-tertiary)',
                        color: txFilter === f.id ? 'var(--accent-blue)' : 'var(--text-muted)',
                        border:
                          txFilter === f.id
                            ? '1px solid var(--accent-blue)'
                            : '1px solid var(--border-primary)',
                        cursor: 'pointer',
                      }}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {transactions.length > 0 && (
                <div className={styles.ledgerSearchWrap}>
                  <Search size={14} className={styles.ledgerSearchIcon} />
                  <input
                    type="text"
                    value={ledgerSearch}
                    onChange={(e) => {
                      setLedgerSearch(e.target.value);
                      setVisibleTxCount(12);
                    }}
                    placeholder={t.bankroll.searchLedgerPlaceholder}
                    aria-label={t.bankroll.searchLedgerPlaceholder}
                    className={styles.ledgerSearchInput}
                  />
                  {ledgerSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setLedgerSearch('');
                        setVisibleTxCount(12);
                      }}
                      className={styles.ledgerSearchClear}
                      aria-label={t.common.cancel}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              )}

              <div className={styles.txList}>
                {sortedTx.length === 0 ? (
                  <div className={styles.emptyState}>{t.bankroll.noTransactions}</div>
                ) : (
                  visibleTx.map((tx) => {
                    const acc = accounts.find((a) => a.id === tx.accountId);
                    const accName = acc?.name || t.bankroll.accountFallback;
                    const realAmount =
                      tx.type === 'withdrawal' ? -Math.abs(tx.amount) : tx.amount;
                    const isPositive = realAmount >= 0;
                    const isTransfer = tx.type === 'transfer' || Boolean(tx.transferGroupId);
                    const isInitialDeposit =
                      tx.type === 'deposit' && tx.notes === 'Initial Balance';
                    const isAdjustment = tx.type === 'adjustment';

                    let txLabel = t.bankroll.sessionResultLabel;
                    if (isInitialDeposit) txLabel = t.bankroll.initialBalanceLabel;
                    else if (isAdjustment) txLabel = t.bankroll.quickSyncAdjLabel;
                    else if (tx.type === 'deposit') txLabel = t.bankroll.depositLabel;
                    else if (tx.type === 'withdrawal') txLabel = t.bankroll.withdrawalLabel;
                    if (isTransfer) txLabel = t.bankroll.transferLabel;

                    const isConfirmingTxDelete = confirmDeleteTxId === tx.id;

                    return (
                      <div key={tx.id} className={styles.txRow}>
                        <div className={styles.txLeft}>
                          <div
                            className={cn(
                              styles.txIcon,
                              isPositive ? styles.iconGreen : styles.iconRed,
                              isTransfer ? styles.iconPurple : '',
                            )}
                          >
                            {isTransfer ? (
                              <ArrowRightLeft size={18} />
                            ) : isPositive ? (
                              <ArrowDownRight size={18} />
                            ) : (
                              <ArrowUpRight size={18} />
                            )}
                          </div>
                          <div className={styles.txInfo}>
                            <span
                              className={styles.txType}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                flexWrap: 'wrap',
                              }}
                            >
                              {txLabel}
                              {tx.sessionId && (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                    padding: '1px 6px',
                                    borderRadius: '4px',
                                    fontSize: '10px',
                                    background: 'var(--accent-blue-bg)',
                                    color: 'var(--accent-blue)',
                                    fontFamily: 'var(--font-mono)',
                                  }}
                                >
                                  <Link2 size={10} /> {t.bankroll.autoSyncedBadge}
                                </span>
                              )}
                              {tx.transferGroupId && (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                    padding: '1px 6px',
                                    borderRadius: '4px',
                                    fontSize: '10px',
                                    background: 'var(--accent-purple-bg)',
                                    color: 'var(--accent-purple)',
                                    fontFamily: 'var(--font-mono)',
                                  }}
                                >
                                  <ArrowRightLeft size={10} /> {t.bankroll.pairedTransferBadge}
                                </span>
                              )}
                            </span>
                            <span className={styles.txMeta}>
                              {formatDate(tx.date, locale)} · {accName}{' '}
                              {tx.notes &&
                              !isInitialDeposit &&
                              !(isAdjustment && tx.notes === 'Quick sync')
                                ? `(${tx.notes})`
                                : ''}
                            </span>
                          </div>
                        </div>
                        <div className={styles.txRight}>
                          <span className={cn(styles.txAmount, getProfitClass(realAmount))}>
                            {formatCurrency(realAmount, acc?.currency || currency, true)}
                          </span>
                          {!isInitialDeposit && !tx.sessionId && (
                            <>
                              {isConfirmingTxDelete ? (
                                <div className={styles.txConfirmGroup}>
                                  <button
                                    type="button"
                                    disabled={reversingTxId === tx.id}
                                    onClick={() => handleDeleteTx(tx.id)}
                                    title={t.bankroll.confirmDeleteTx}
                                    className={styles.confirmYesBtn}
                                  >
                                    {reversingTxId === tx.id ? (
                                      <Loader2 size={12} className={styles.spinIcon} />
                                    ) : (
                                      '✓'
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={reversingTxId === tx.id}
                                    onClick={() => setConfirmDeleteTxId(null)}
                                    title={t.common.cancel}
                                    className={styles.confirmNoBtn}
                                  >
                                    ✕
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className={styles.deleteTxBtn}
                                  disabled={reversingTxId === tx.id}
                                  onClick={() => setConfirmDeleteTxId(tx.id)}
                                  title={
                                    tx.transferGroupId
                                      ? t.bankroll.reverseTransferTooltip
                                      : t.bankroll.reverseTxTooltip
                                  }
                                >
                                  {reversingTxId === tx.id ? (
                                    <Loader2 size={14} className={styles.spinIcon} />
                                  ) : (
                                    <X size={16} />
                                  )}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              {sortedTx.length > visibleTxCount && (
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: '1rem' }}>
                  <button
                    type="button"
                    className={styles.actionBtn}
                    style={{ padding: '4px 12px' }}
                    onClick={() => setVisibleTxCount((prev) => prev + 12)}
                  >
                    <span>
                      {t.bankroll.loadMore} ({sortedTx.length - visibleTxCount}{' '}
                      {t.bankroll.remaining})
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Deposit / Withdrawal Modal (Portaled) */}
      {mounted &&
        showTxModal &&
        createPortal(
          <div
            className={styles.modalOverlay}
            onClick={() => !isSubmitting && setShowTxModal(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="tx-modal-title"
          >
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <h3 id="tx-modal-title">
                  {txForm.type === 'deposit'
                    ? t.bankroll.addDepositTitle
                    : t.bankroll.addWithdrawalTitle}
                </h3>
                <button
                  type="button"
                  className={styles.closeBtn}
                  disabled={isSubmitting}
                  onClick={() => setShowTxModal(false)}
                  aria-label={t.common.closeModal}
                >
                  <X size={20} />
                </button>
              </div>
              <form className={styles.form} onSubmit={handleAddTx}>
                <div className={styles.formGroup}>
                  <label htmlFor="tx-amount">
                    {t.bankroll.amountLabel} ({selectedTxAccount?.currency || currency}) *
                  </label>
                  <input
                    id="tx-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={txForm.amount}
                    onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })}
                    placeholder="500"
                    required
                  />
                  {isWithdrawalOverBalance ? (
                    <span className={styles.fieldError}>{t.bankroll.insufficientBalance}</span>
                  ) : isWithdrawalEmptyZeroBalance ? (
                    <span className={styles.fieldHint}>{t.bankroll.zeroBalanceHint}</span>
                  ) : null}
                </div>
                <div className={styles.formGroup}>
                  <label htmlFor="tx-account">{t.bankroll.accountLabel} *</label>
                  <select
                    id="tx-account"
                    value={txForm.accountId}
                    onChange={(e) => setTxForm({ ...txForm, accountId: e.target.value })}
                    required
                  >
                    <option value="" disabled>
                      {t.bankroll.selectAccount}
                    </option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatCurrency(a.balance, a.currency || currency)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.formGroup}>
                  <label htmlFor="tx-date">{t.sessions.date} *</label>
                  <input
                    id="tx-date"
                    type="date"
                    max={getTodayDateInput()}
                    value={txForm.date}
                    onChange={(e) => setTxForm({ ...txForm, date: e.target.value })}
                    required
                  />
                </div>
                <div className={styles.formGroup}>
                  <label htmlFor="tx-notes">{t.sessions.notes}</label>
                  <input
                    id="tx-notes"
                    type="text"
                    maxLength={500}
                    value={txForm.notes}
                    onChange={(e) => setTxForm({ ...txForm, notes: e.target.value })}
                    placeholder={t.bankroll.optionalNotes}
                  />
                </div>
                <div className={styles.modalFooter}>
                  <button
                    type="button"
                    className={styles.cancelBtn}
                    disabled={isSubmitting}
                    onClick={() => setShowTxModal(false)}
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    className={styles.saveBtn}
                    disabled={isSubmitting || isWithdrawalOverBalance || isWithdrawalEmptyZeroBalance}
                  >
                    {isSubmitting ? t.common.loading : t.common.save}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}

      {/* New Account Modal (Portaled) */}
      {mounted &&
        showAccModal &&
        createPortal(
          <div
            className={styles.modalOverlay}
            onClick={() => !isSubmitting && setShowAccModal(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="acc-modal-title"
          >
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <h3 id="acc-modal-title">{t.bankroll.addNewAccountTitle}</h3>
                <button
                  type="button"
                  className={styles.closeBtn}
                  disabled={isSubmitting}
                  onClick={() => setShowAccModal(false)}
                  aria-label={t.common.closeModal}
                >
                  <X size={20} />
                </button>
              </div>
              <form className={styles.form} onSubmit={handleAddAcc}>
                <div className={styles.formGroup}>
                  <label htmlFor="acc-category">{t.bankroll.categoryLabel} *</label>
                  <select
                    id="acc-category"
                    value={accForm.category}
                    onChange={(e) => {
                      const newCat = e.target.value as BankrollCategory;
                      setAccForm((prev) => ({
                        ...prev,
                        category: newCat,
                        name:
                          newCat === 'poker_room'
                            ? getPlatformLabel(prev.platform, locale)
                            : '',
                      }));
                    }}
                    required
                  >
                    <option value="poker_room">{t.bankroll.catOptionRoom}</option>
                    <option value="e_wallet">{t.bankroll.catOptionWallet}</option>
                    <option value="crypto">{t.bankroll.catOptionCrypto}</option>
                    <option value="bank_account">{t.bankroll.catOptionBank}</option>
                    <option value="cash">{t.bankroll.catOptionCash}</option>
                  </select>
                </div>
                {accForm.category === 'poker_room' && (
                  <div className={styles.formGroup}>
                    <label htmlFor="acc-platform">{t.bankroll.roomPlatformLabel} *</label>
                    <select
                      id="acc-platform"
                      value={accForm.platform}
                      onChange={(e) => {
                        const newPlat = e.target.value as Platform;
                        const prevDefaultName = getPlatformLabel(accForm.platform, locale);
                        setAccForm((prev) => ({
                          ...prev,
                          platform: newPlat,
                          name:
                            !prev.name || prev.name === prevDefaultName
                              ? getPlatformLabel(newPlat, locale)
                              : prev.name,
                        }));
                      }}
                      required
                    >
                      {(Object.keys(platformLabels) as Platform[]).map((k) => (
                        <option key={k} value={k}>
                          {getPlatformLabel(k, locale)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className={styles.formGroup}>
                  <label htmlFor="acc-name">{t.bankroll.displayNameLabel} *</label>
                  <input
                    id="acc-name"
                    type="text"
                    maxLength={100}
                    value={accForm.name}
                    onChange={(e) => setAccForm({ ...accForm, name: e.target.value })}
                    placeholder="PokerStars IT, Skrill, Fineco"
                    required
                  />
                </div>
                <div className={styles.formGroup}>
                  <label htmlFor="acc-balance">
                    {t.bankroll.initialBalanceInput} ({currency}) *
                  </label>
                  <input
                    id="acc-balance"
                    type="number"
                    step="0.01"
                    min="0"
                    value={accForm.balance}
                    onChange={(e) => setAccForm({ ...accForm, balance: e.target.value })}
                    placeholder="0.00"
                    required
                  />
                </div>
                <div className={styles.modalFooter}>
                  <button
                    type="button"
                    className={styles.cancelBtn}
                    disabled={isSubmitting}
                    onClick={() => setShowAccModal(false)}
                  >
                    {t.common.cancel}
                  </button>
                  <button type="submit" className={styles.saveBtn} disabled={isSubmitting}>
                    {isSubmitting ? t.common.loading : t.bankroll.saveAccountBtn}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}

      {/* Transfer Modal (Portaled) */}
      {mounted &&
        showTransferModal &&
        createPortal(
          <div
            className={styles.modalOverlay}
            onClick={() => !isSubmitting && setShowTransferModal(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="transfer-modal-title"
          >
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <h3 id="transfer-modal-title">{t.bankroll.transferFundsTitle}</h3>
                <button
                  type="button"
                  className={styles.closeBtn}
                  disabled={isSubmitting}
                  onClick={() => setShowTransferModal(false)}
                  aria-label={t.common.closeModal}
                >
                  <X size={20} />
                </button>
              </div>
              <form className={styles.form} onSubmit={handleTransfer}>
                <div className={styles.formGroup}>
                  <label htmlFor="transfer-from">{t.bankroll.fromLabel} *</label>
                  <select
                    id="transfer-from"
                    value={transferForm.fromId}
                    onChange={(e) => {
                      const newFrom = e.target.value;
                      const fallbackTo = accounts.find((a) => a.id !== newFrom)?.id || '';
                      setTransferForm((prev) => ({
                        ...prev,
                        fromId: newFrom,
                        toId: prev.toId === newFrom ? fallbackTo : prev.toId,
                      }));
                    }}
                    required
                  >
                    <option value="" disabled>
                      {t.bankroll.selectOrigin}
                    </option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({formatCurrency(a.balance, a.currency || currency)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.formGroup}>
                  <label htmlFor="transfer-to">{t.bankroll.toLabel} *</label>
                  <select
                    id="transfer-to"
                    value={transferForm.toId}
                    onChange={(e) => setTransferForm({ ...transferForm, toId: e.target.value })}
                    required
                  >
                    <option value="" disabled>
                      {t.bankroll.selectDestination}
                    </option>
                    {accounts
                      .filter((a) => a.id !== transferForm.fromId)
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({formatCurrency(a.balance, a.currency || currency)})
                        </option>
                      ))}
                  </select>
                </div>
                <div className={styles.formGroup}>
                  <label htmlFor="transfer-amount">
                    {t.bankroll.amountLabel} ({selectedFromAccount?.currency || currency}) *
                  </label>
                  <input
                    id="transfer-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={transferForm.amount}
                    onChange={(e) => setTransferForm({ ...transferForm, amount: e.target.value })}
                    placeholder="0.00"
                    required
                  />
                  {isTransferOverBalance ? (
                    <span className={styles.fieldError}>{t.bankroll.insufficientBalance}</span>
                  ) : isTransferEmptyZeroBalance ? (
                    <span className={styles.fieldHint}>{t.bankroll.zeroBalanceHint}</span>
                  ) : null}
                </div>
                <div className={styles.formGroup}>
                  <label htmlFor="transfer-date">{t.sessions.date} *</label>
                  <input
                    id="transfer-date"
                    type="date"
                    max={getTodayDateInput()}
                    value={transferForm.date}
                    onChange={(e) => setTransferForm({ ...transferForm, date: e.target.value })}
                    required
                  />
                </div>
                <div className={styles.formGroup}>
                  <label htmlFor="transfer-notes">{t.sessions.notes}</label>
                  <input
                    id="transfer-notes"
                    type="text"
                    maxLength={500}
                    value={transferForm.notes}
                    onChange={(e) => setTransferForm({ ...transferForm, notes: e.target.value })}
                    placeholder={t.bankroll.transferNotesPlaceholder}
                  />
                </div>
                <div className={styles.modalFooter}>
                  <button
                    type="button"
                    className={styles.cancelBtn}
                    disabled={isSubmitting}
                    onClick={() => setShowTransferModal(false)}
                  >
                    {t.common.cancel}
                  </button>
                  <button
                    type="submit"
                    className={styles.saveBtn}
                    disabled={
                      isSubmitting ||
                      !transferForm.fromId ||
                      !transferForm.toId ||
                      transferForm.fromId === transferForm.toId ||
                      isTransferOverBalance ||
                      isTransferEmptyZeroBalance
                    }
                  >
                    {isSubmitting ? t.common.loading : t.bankroll.transfer}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}

      <SyncBalancesModal isOpen={showSyncModal} onClose={() => setShowSyncModal(false)} />
      <p
        style={{
          marginTop: '16px',
          fontSize: '12px',
          color: 'var(--text-muted)',
          lineHeight: 1.5,
          textAlign: 'center',
        }}
      >
        {t.settings.exportLegalDisclaimer}
      </p>
    </>
  );
}
