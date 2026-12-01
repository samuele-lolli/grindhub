'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { RefreshCw, Loader2, ChevronUp, ChevronDown, ArrowRight } from 'lucide-react';
import { useBankrollStore } from '@/stores/bankroll-store';
import { useProfileStore } from '@/stores/profile-store';
import { useSettingsStore } from '@/stores/settings-store';
import { bankrollService } from '@/lib/services/bankroll-service';
import { useI18n } from '@/i18n';
import { useToast } from './Toast';
import { Modal } from './Modal';
import { formatCurrency, getCurrencySymbol, getProfitClass, dateInputToIso } from '@/lib/utils';
import localStyles from './SyncBalancesModal.module.css';

interface SyncBalancesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * SyncBalancesModal — Pre-fetches fresh live balances when opened and submits
 * all balance changes atomically via `batch_sync_account_balances` RPC.
 */
export function SyncBalancesModal({ isOpen, onClose }: SyncBalancesModalProps) {
  const { t, formatMessage } = useI18n();
  const accounts = useBankrollStore((s) => s.accounts);
  const syncAccountBalancesBatch = useBankrollStore((s) => s.syncAccountBalancesBatch);
  const settings = useSettingsStore((s) => s.settings);
  const defaultCurrency = settings?.currency || 'EUR';
  const { toast } = useToast();

  const [balances, setBalances] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [syncDate, setSyncDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const wasOpenRef = useRef(false);
  const dirtyIdsRef = useRef(new Set<string>());

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const pokerRoomAccounts = useMemo(
    () => accounts.filter((a) => a.category === 'poker_room'),
    [accounts],
  );
  const otherAccounts = useMemo(
    () => accounts.filter((a) => a.category !== 'poker_room'),
    [accounts],
  );
  const orderedAccounts = useMemo(
    () => [...pokerRoomAccounts, ...otherAccounts],
    [pokerRoomAccounts, otherAccounts],
  );

  // Initialize inputs ONLY when modal transitions from closed -> open, and pre-fetch fresh DB balances
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      dirtyIdsRef.current.clear();
      const currentAccounts = useBankrollStore.getState().accounts;
      const initial: Record<string, string> = {};
      currentAccounts.forEach((acc) => {
        initial[acc.id] = acc.balance.toString();
      });
      setBalances(initial);
      setNotes('');
      setSyncDate(format(new Date(), 'yyyy-MM-dd'));

      const userId = useProfileStore.getState().profile?.id;
      if (userId) {
        let cancelled = false;
        void bankrollService
          .fetchAccounts(userId)
          .then((fresh) => {
            if (cancelled || !wasOpenRef.current) return;
            if (useProfileStore.getState().profile?.id !== userId) return;
            useBankrollStore.getState().setAccounts(fresh);
            setBalances((prev) => {
              const next = { ...prev };
              for (const acc of fresh) {
                if (!dirtyIdsRef.current.has(acc.id)) {
                  next[acc.id] = acc.balance.toString();
                }
              }
              return next;
            });
          })
          .catch(() => undefined);
        return () => {
          cancelled = true;
        };
      }
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
    }
  }, [isOpen]);

  const stepBalance = (accId: string, fallbackBalance: number, delta: number) => {
    dirtyIdsRef.current.add(accId);
    setBalances((prev) => {
      const parsed = parseFloat(prev[accId]);
      const base = Number.isFinite(parsed) ? parsed : fallbackBalance;
      const next = Math.round((base + delta) * 100) / 100;
      return { ...prev, [accId]: next.toString() };
    });
  };

  const pendingAdjustments = useMemo(() => {
    const list: { accountId: string; newBalance: number; delta: number }[] = [];
    for (const acc of orderedAccounts) {
      const raw = balances[acc.id];
      if (raw === undefined || raw.trim() === '') continue;
      const newBalance = parseFloat(raw);
      if (!Number.isFinite(newBalance)) continue;
      const newCents = Math.round(newBalance * 100);
      const oldCents = Math.round(acc.balance * 100);
      const deltaCents = newCents - oldCents;
      if (deltaCents !== 0) {
        list.push({
          accountId: acc.id,
          newBalance: newCents / 100,
          delta: deltaCents / 100,
        });
      }
    }
    return list;
  }, [orderedAccounts, balances]);

  const totalNetDelta = useMemo(() => {
    const totalCents = pendingAdjustments.reduce((sum, item) => sum + Math.round(item.delta * 100), 0);
    return totalCents / 100;
  }, [pendingAdjustments]);

  const hasChanges = pendingAdjustments.length > 0;
  const hasBlankInput = useMemo(
    () =>
      orderedAccounts.some(
        (acc) => balances[acc.id] !== undefined && balances[acc.id].trim() === '',
      ),
    [orderedAccounts, balances],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || !hasChanges) return;
    if (pendingAdjustments.some((item) => Math.abs(item.newBalance) >= 1e12)) {
      toast.error(t.syncModal.syncErrorToast);
      return;
    }

    setIsSubmitting(true);
    const memo = notes.trim() || 'Quick sync';
    const effectiveDateStr = syncDate && syncDate <= todayStr ? syncDate : todayStr;

    try {
      const { updatedCount } = await syncAccountBalancesBatch(
        pendingAdjustments.map((item) => ({
          accountId: item.accountId,
          newBalance: item.newBalance,
        })),
        dateInputToIso(effectiveDateStr),
        memo,
      );

      if (updatedCount > 0) {
        toast.success(formatMessage('syncModal.syncedToast', { count: updatedCount }));
      }
      onClose();
    } catch (err) {
      console.error('Quick sync failed:', err);
      toast.error(t.syncModal.syncErrorToast);
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderAccountRow = (acc: (typeof accounts)[number]) => {
    const currentVal = balances[acc.id] ?? '';
    const parsedVal = currentVal.trim() === '' ? NaN : parseFloat(currentVal);
    const diffCents = Number.isFinite(parsedVal)
      ? Math.round(parsedVal * 100) - Math.round(acc.balance * 100)
      : 0;
    const diffNum = diffCents / 100;
    const accCurrency = acc.currency || defaultCurrency;

    return (
      <div key={acc.id} className={localStyles.accountRow}>
        <div className={localStyles.accountInfo}>
          <span className={localStyles.accountName}>{acc.name}</span>
          <span className={localStyles.oldBalance}>
            {t.syncModal.was} {formatCurrency(acc.balance, accCurrency)}
          </span>
        </div>

        <div className={localStyles.inputWrap}>
          <span className={localStyles.currencySymbol}>
            {getCurrencySymbol(accCurrency)}
          </span>
          <input
            type="number"
            step="0.01"
            disabled={isSubmitting}
            className={localStyles.balanceInput}
            value={currentVal}
            onChange={(e) => {
              dirtyIdsRef.current.add(acc.id);
              setBalances((prev) => ({ ...prev, [acc.id]: e.target.value }));
            }}
            placeholder="0.00"
          />
          <div className={localStyles.stepperCol}>
            <button
              type="button"
              tabIndex={-1}
              aria-label={formatMessage('syncModal.increaseAria', { name: acc.name })}
              className={localStyles.stepBtn}
              disabled={isSubmitting}
              onClick={() => stepBalance(acc.id, acc.balance, 1)}
            >
              <ChevronUp size={11} strokeWidth={2.5} />
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label={formatMessage('syncModal.decreaseAria', { name: acc.name })}
              className={localStyles.stepBtn}
              disabled={isSubmitting}
              onClick={() => stepBalance(acc.id, acc.balance, -1)}
            >
              <ChevronDown size={11} strokeWidth={2.5} />
            </button>
          </div>
        </div>

        {diffNum !== 0 && (
          <div
            className={`${localStyles.diff} ${
              diffNum > 0 ? localStyles.diffPos : localStyles.diffNeg
            }`}
          >
            {formatCurrency(diffNum, accCurrency, true)}
          </div>
        )}
      </div>
    );
  };

  return (
    <Modal isOpen={isOpen} onClose={() => !isSubmitting && onClose()} title={t.syncModal.title}>
      <form onSubmit={handleSubmit} className={localStyles.form}>
        <p className={localStyles.description}>{t.syncModal.description}</p>

        <div className={localStyles.accountList}>
          {orderedAccounts.length === 0 ? (
            <div className={localStyles.empty}>
              <p>{t.syncModal.empty}</p>
              <Link href="/bankroll" onClick={onClose} className={localStyles.goToBankrollBtn}>
                {t.syncModal.goToBankroll} <ArrowRight size={14} />
              </Link>
            </div>
          ) : (
            <>
              {pokerRoomAccounts.map(renderAccountRow)}
              {otherAccounts.length > 0 && (
                <>
                  <div className={localStyles.otherSectionTitle}>
                    {t.syncModal.otherAccountsSection}
                  </div>
                  {otherAccounts.map(renderAccountRow)}
                </>
              )}
            </>
          )}
        </div>

        {orderedAccounts.length > 0 && (
          <div className={localStyles.metaSection}>
            <span className={localStyles.negativeHint}>{t.syncModal.negativeHint}</span>
            {hasBlankInput && (
              <span className={localStyles.blankHint}>{t.syncModal.blankZeroHint}</span>
            )}
            <div className={localStyles.dateRow}>
              <label htmlFor="sync-date-input" className={localStyles.dateLabel}>
                {t.syncModal.dateLabel}
              </label>
              <input
                id="sync-date-input"
                type="date"
                max={todayStr}
                value={syncDate}
                disabled={isSubmitting}
                onChange={(e) => setSyncDate(e.target.value || todayStr)}
                className={localStyles.dateInput}
              />
            </div>
            <span className={localStyles.blankHint}>{t.syncModal.backdateHint}</span>
            <input
              type="text"
              maxLength={500}
              value={notes}
              disabled={isSubmitting}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t.syncModal.notesPlaceholder}
              className={localStyles.notesInput}
            />
            <div className={localStyles.totalDeltaRow}>
              <span className={localStyles.totalDeltaLabel}>{t.syncModal.totalDelta}</span>
              <span className={`${localStyles.totalDeltaValue} ${getProfitClass(totalNetDelta)}`}>
                {formatCurrency(totalNetDelta, defaultCurrency, true)}
              </span>
            </div>
          </div>
        )}

        <div className={localStyles.footer}>
          <button
            type="button"
            className={localStyles.cancelBtn}
            onClick={onClose}
            disabled={isSubmitting}
          >
            {t.syncModal.cancel}
          </button>
          <button
            type="submit"
            className={localStyles.submitBtn}
            disabled={!hasChanges || isSubmitting}
          >
            {isSubmitting ? (
              <Loader2 size={16} className={localStyles.spinIcon} />
            ) : (
              <RefreshCw size={16} />
            )}
            {isSubmitting ? t.syncModal.syncing : t.syncModal.syncBtn}
          </button>
        </div>
      </form>
    </Modal>
  );
}
