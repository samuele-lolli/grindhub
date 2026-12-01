'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Target,
  CheckCircle2,
  Trophy,
  Plus,
  Flame,
  Zap,
  Star,
  Award,
  TrendingUp,
  Calendar,
  Shield,
  Crown,
  Gem,
  X,
  Lock,
  Clock,
  Minus,
  Wallet,
  Edit3,
  Pause,
  Play,
  AlertCircle,
  Check,
  RotateCcw,
} from 'lucide-react';
import { useGoalsStore, ACHIEVEMENT_DEFINITIONS } from '@/stores/goals-store';
import { useSessionStore } from '@/stores/session-store';
import { useBankrollStore } from '@/stores/bankroll-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useProfileStore } from '@/stores/profile-store';
import { Tooltip as UITooltip } from '@/components/ui/Tooltip';
import { useToast } from '@/components/ui/Toast';
import { useI18n } from '@/i18n';
import {
  formatDate,
  formatCurrency,
  getCurrencySymbol,
  formatNumber,
  dateInputToIso,
  isoToDateInput,
  getCalendarDaysRemaining,
  sumAccountBalances,
} from '@/lib/utils';
import {
  evaluateGoalMetric,
  getGoalPresetDateRange,
  type GoalPeriodPreset,
} from '@/lib/goal-math';
import type { Goal, GoalType } from '@/types';
import styles from './page.module.css';

function getTodayInputStr(): string {
  return isoToDateInput(new Date().toISOString());
}

function getDefaultDeadlineInput(): string {
  return isoToDateInput(new Date(Date.now() + 30 * 86400000).toISOString());
}

interface GoalTemplateItem {
  id: string;
  title: string;
  description: string;
  type: GoalType;
  targetValue: number;
  icon: React.ReactNode;
}

export default function GoalsPage() {
  const { t, locale, formatMessage } = useI18n();
  const { toast } = useToast();
  const goals = useGoalsStore((s) => s.goals);
  const achievements = useGoalsStore((s) => s.achievements);
  const addGoal = useGoalsStore((s) => s.addGoal);
  const updateGoal = useGoalsStore((s) => s.updateGoal);
  const deleteGoal = useGoalsStore((s) => s.deleteGoal);
  const updateProgress = useGoalsStore((s) => s.updateProgress);

  const profile = useProfileStore((s) => s.profile);
  const sessions = useSessionStore((s) => s.sessions);
  const getStats = useSessionStore((s) => s.getStats);
  const accounts = useBankrollStore((s) => s.accounts);
  const transactions = useBankrollStore((s) => s.transactions);
  const settings = useSettingsStore((s) => s.settings);
  const currency = settings?.currency || 'EUR';
  const currencySym = getCurrencySymbol(currency);

  const stats = useMemo(() => getStats(sessions), [getStats, sessions]);
  const playableBankroll = useMemo(() => sumAccountBalances(accounts, true), [accounts]);

  const [showModal, setShowModal] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [resumeOnEditSave, setResumeOnEditSave] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [updatingGoalId, setUpdatingGoalId] = useState<string | null>(null);
  const [togglingGoalId, setTogglingGoalId] = useState<string | null>(null);
  const [deletingGoalId, setDeletingGoalId] = useState<string | null>(null);
  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    title: '',
    description: '',
    type: 'volume' as GoalType,
    targetValue: '',
    periodPreset: 'custom' as GoalPeriodPreset,
    startDate: '',
    deadline: '',
    excludeDeposits: true,
  });

  const goalTypeOptions: { value: GoalType; label: string; icon: React.ReactNode }[] = useMemo(
    () => [
      { value: 'volume', label: t.goals.volume, icon: <Target size={20} /> },
      { value: 'profit', label: t.goals.profit, icon: <TrendingUp size={20} /> },
      { value: 'bankroll', label: t.goals.bankroll, icon: <Wallet size={20} /> },
      { value: 'roi', label: t.goals.roi, icon: <Star size={20} /> },
      { value: 'time', label: t.goals.time, icon: <Clock size={20} /> },
      { value: 'custom', label: t.goals.custom, icon: <Zap size={20} /> },
    ],
    [t.goals]
  );

  const activeGoals = useMemo(() => goals.filter((g) => g.status === 'active'), [goals]);
  const pausedGoals = useMemo(() => goals.filter((g) => g.status === 'paused'), [goals]);
  const completedGoals = useMemo(() => goals.filter((g) => g.status === 'completed'), [goals]);
  const failedGoals = useMemo(() => goals.filter((g) => g.status === 'failed'), [goals]);

  const goalTemplates: GoalTemplateItem[] = useMemo(
    () => [
      {
        id: 't1',
        title: t.goals.templates.vol_100.title,
        description: t.goals.templates.vol_100.description,
        type: 'volume',
        targetValue: 100,
        icon: <Target size={20} />,
      },
      {
        id: 't2',
        title: t.goals.templates.vol_500.title,
        description: t.goals.templates.vol_500.description,
        type: 'volume',
        targetValue: 500,
        icon: <Flame size={20} />,
      },
      {
        id: 't3',
        title: t.goals.templates.prof_500.title,
        description: t.goals.templates.prof_500.description,
        type: 'profit',
        targetValue: 500,
        icon: <TrendingUp size={20} />,
      },
      {
        id: 't4',
        title: t.goals.templates.prof_2000.title,
        description: t.goals.templates.prof_2000.description,
        type: 'profit',
        targetValue: 2000,
        icon: <Gem size={20} />,
      },
      {
        id: 't8',
        title: t.goals.templates.br_5000.title,
        description: t.goals.templates.br_5000.description,
        type: 'bankroll',
        targetValue: 5000,
        icon: <Wallet size={20} />,
      },
      {
        id: 't5',
        title: t.goals.templates.roi_20.title,
        description: t.goals.templates.roi_20.description,
        type: 'roi',
        targetValue: 20,
        icon: <Star size={20} />,
      },
      {
        id: 't6',
        title: t.goals.templates.roi_35.title,
        description: t.goals.templates.roi_35.description,
        type: 'roi',
        targetValue: 35,
        icon: <Crown size={20} />,
      },
      {
        id: 't7',
        title: t.goals.templates.time_50.title,
        description: t.goals.templates.time_50.description,
        type: 'time',
        targetValue: 50,
        icon: <Clock size={20} />,
      },
    ],
    [t.goals.templates]
  );

  const unlockedAchievements = useMemo(() => {
    const unlockedIds = new Set<string>([
      ...(profile?.achievements || []),
      ...achievements.filter((a) => a.unlockedAt).map((a) => a.id),
    ]);
    return ACHIEVEMENT_DEFINITIONS.filter((d) => unlockedIds.has(d.id)).map((def) => {
      const loc = t.goals.achievementList[def.id as keyof typeof t.goals.achievementList];
      const realUnlockedAt = profile?.achievementDates?.[def.id];
      return {
        ...def,
        unlockedAt: realUnlockedAt,
        title: loc?.name || def.name,
        description: loc?.description || def.description,
      };
    });
  }, [achievements, profile?.achievements, profile?.achievementDates, t]);

  const lockedAchievements = useMemo(() => {
    const unlockedIds = new Set<string>([
      ...(profile?.achievements || []),
      ...achievements.filter((a) => a.unlockedAt).map((a) => a.id),
    ]);
    return ACHIEVEMENT_DEFINITIONS.filter((d) => !unlockedIds.has(d.id)).map((d) => {
      const loc = t.goals.achievementList[d.id as keyof typeof t.goals.achievementList];
      return {
        ...d,
        name: loc?.name || d.name,
        description: loc?.description || d.description,
      };
    });
  }, [achievements, profile?.achievements, t]);

  useEffect(() => {
    if (!showModal) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        setShowModal(false);
        setEditingGoalId(null);
        setResumeOnEditSave(false);
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleEsc);
    };
  }, [showModal, isSubmitting]);

  const todayInputStr = getTodayInputStr();

  const openCreateModal = () => {
    const today = getTodayInputStr();
    setEditingGoalId(null);
    setResumeOnEditSave(false);
    setForm({
      title: '',
      description: '',
      type: 'volume',
      targetValue: '',
      periodPreset: 'custom',
      startDate: today,
      deadline: getDefaultDeadlineInput(),
      excludeDeposits: true,
    });
    setShowModal(true);
  };

  const openEditModal = (goal: Goal) => {
    const today = getTodayInputStr();
    setEditingGoalId(goal.id);
    setResumeOnEditSave(false);
    setForm({
      title: goal.title,
      description: goal.description || '',
      type: goal.type,
      targetValue: goal.targetValue.toString(),
      periodPreset: 'custom',
      startDate: goal.startDate
        ? isoToDateInput(goal.startDate)
        : goal.createdAt
          ? isoToDateInput(goal.createdAt)
          : today,
      deadline: goal.deadline ? isoToDateInput(goal.deadline) : '',
      excludeDeposits: goal.excludeDeposits ?? true,
    });
    setShowModal(true);
  };

  const handleRepeatGoal = (goal: Goal) => {
    const today = getTodayInputStr();
    const range = getGoalPresetDateRange('this_month');
    setEditingGoalId(null);
    setResumeOnEditSave(false);
    setForm({
      title: goal.title,
      description: goal.description || '',
      type: goal.type,
      targetValue: goal.targetValue.toString(),
      periodPreset: 'this_month',
      startDate: today,
      deadline: range.deadlineInput >= today ? range.deadlineInput : getDefaultDeadlineInput(),
      excludeDeposits: goal.excludeDeposits ?? true,
    });
    setShowModal(true);
  };

  const handlePeriodPresetChange = (preset: GoalPeriodPreset) => {
    const { startDateInput, deadlineInput } = getGoalPresetDateRange(preset);
    setForm((prev) => ({
      ...prev,
      periodPreset: preset,
      startDate: startDateInput,
      deadline: deadlineInput,
    }));
  };

  const applyTemplateToForm = (template: GoalTemplateItem) => {
    const localizeMoney = (txt: string) =>
      template.type === 'profit' || template.type === 'bankroll'
        ? txt.replace(/[€$£]/g, currencySym)
        : txt;
    const isMonthlyTemplate =
      template.id === 't1' || template.id === 't2' || template.id === 't4';
    const preset: GoalPeriodPreset = isMonthlyTemplate ? 'this_month' : 'custom';
    const range = getGoalPresetDateRange(preset);

    setForm((prev) => ({
      ...prev,
      title: localizeMoney(template.title),
      description: localizeMoney(template.description),
      type: template.type,
      targetValue: String(template.targetValue),
      periodPreset: preset,
      startDate: range.startDateInput,
      deadline: range.deadlineInput,
      excludeDeposits: true,
    }));
  };

  const handleSaveGoal = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      if (isSubmitting) return;

      const cleanTitle = form.title.trim();
      if (!cleanTitle) {
        toast.error(t.goals.titleRequiredErr);
        return;
      }

      const parsedTarget = parseFloat(form.targetValue);
      if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
        toast.error(t.goals.targetPositiveErr);
        return;
      }

      if (parsedTarget >= 1e12) {
        toast.error(t.goals.targetMaxError);
        return;
      }

      const today = getTodayInputStr();
      const startDateStr = form.startDate || today;
      const deadlineStr = form.deadline || getDefaultDeadlineInput();

      if (startDateStr > deadlineStr) {
        toast.error(t.goals.invalidDateRangeErr);
        return;
      }

      const startDateIso = dateInputToIso(startDateStr);
      const deadlineIso = dateInputToIso(deadlineStr);

      const editingGoal = editingGoalId ? goals.find((g) => g.id === editingGoalId) : null;
      const mustHaveNonExpiredDeadline =
        !editingGoal ||
        resumeOnEditSave ||
        editingGoal.status === 'active' ||
        editingGoal.status === 'paused';

      if (mustHaveNonExpiredDeadline && getCalendarDaysRemaining(deadlineIso) < 0) {
        toast.error(t.goals.expiredOn);
        return;
      }

      if (form.type === 'bankroll') {
        const currentBankrollMetric = evaluateGoalMetric(
          {
            type: 'bankroll',
            startDate: startDateIso,
            createdAt: editingGoal?.createdAt || new Date().toISOString(),
            deadline: deadlineIso,
            excludeDeposits: form.excludeDeposits,
            baselineValue: editingGoal?.baselineValue ?? playableBankroll,
            currentValue: editingGoal?.currentValue ?? 0,
          },
          sessions,
          accounts,
          transactions,
        ).value;

        if (parsedTarget <= currentBankrollMetric) {
          toast.error(t.goals.targetAlreadyMet);
          return;
        }
      }

      setIsSubmitting(true);
      try {
        if (editingGoalId) {
          const prevGoal = goals.find((g) => g.id === editingGoalId);
          const typeChanged = Boolean(prevGoal && prevGoal.type !== form.type);
          await updateGoal(editingGoalId, {
            title: cleanTitle,
            description: form.description.trim(),
            type: form.type,
            targetValue: parsedTarget,
            startDate: startDateIso,
            deadline: deadlineIso,
            excludeDeposits: form.excludeDeposits,
            ...(resumeOnEditSave ? { status: 'active' as const } : {}),
          });
          if (typeChanged) {
            setCustomDrafts((prev) => {
              const next = { ...prev };
              delete next[editingGoalId];
              return next;
            });
          }
          toast.success(t.goals.goalUpdatedToast);
        } else {
          await addGoal({
            title: cleanTitle,
            description: form.description.trim(),
            type: form.type,
            targetValue: parsedTarget,
            currentValue: 0,
            startDate: startDateIso,
            deadline: deadlineIso,
            excludeDeposits: form.excludeDeposits,
            baselineValue: form.type === 'bankroll' ? playableBankroll : 0,
            status: 'active',
          });
          toast.success(t.goals.goalSavedToast);
        }

        setShowModal(false);
        setEditingGoalId(null);
        setResumeOnEditSave(false);
        setForm({
          title: '',
          description: '',
          type: 'volume',
          targetValue: '',
          periodPreset: 'custom',
          startDate: getTodayInputStr(),
          deadline: getDefaultDeadlineInput(),
          excludeDeposits: true,
        });
      } catch {
        toast.error(t.common.error);
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      isSubmitting,
      form,
      playableBankroll,
      sessions,
      accounts,
      transactions,
      editingGoalId,
      resumeOnEditSave,
      goals,
      updateGoal,
      addGoal,
      toast,
      t.goals,
      t.common.error,
    ]
  );

  const handleCustomProgressUpdate = useCallback(
    async (goalId: string, nextValue: number) => {
      if (updatingGoalId === goalId) return;
      const safeVal = Math.max(0, Math.round(nextValue * 100) / 100);
      setUpdatingGoalId(goalId);
      try {
        await updateProgress(goalId, safeVal);
        setCustomDrafts((prev) => ({ ...prev, [goalId]: String(safeVal) }));
      } catch {
        const persistedGoal = useGoalsStore.getState().goals.find((g) => g.id === goalId);
        setCustomDrafts((prev) => ({
          ...prev,
          [goalId]: String(persistedGoal?.currentValue ?? 0),
        }));
        toast.error(t.common.error);
      } finally {
        setUpdatingGoalId(null);
      }
    },
    [updatingGoalId, updateProgress, toast, t.common.error]
  );

  const handleTogglePause = async (goal: Goal) => {
    if (togglingGoalId) return;
    if (goal.status === 'paused' && goal.deadline && getCalendarDaysRemaining(goal.deadline) < 0) {
      const today = getTodayInputStr();
      setEditingGoalId(goal.id);
      setResumeOnEditSave(true);
      setForm({
        title: goal.title,
        description: goal.description || '',
        type: goal.type,
        targetValue: goal.targetValue.toString(),
        periodPreset: 'custom',
        startDate: goal.startDate
          ? isoToDateInput(goal.startDate)
          : goal.createdAt
            ? isoToDateInput(goal.createdAt)
            : today,
        deadline: getDefaultDeadlineInput(),
        excludeDeposits: goal.excludeDeposits ?? true,
      });
      setShowModal(true);
      toast.info(t.goals.expiredPaused);
      return;
    }

    setTogglingGoalId(goal.id);
    try {
      const nextStatus = goal.status === 'paused' ? 'active' : 'paused';
      await updateGoal(goal.id, { status: nextStatus });
      toast.info(t.goals.goalUpdatedToast);
    } catch {
      toast.error(t.common.error);
    } finally {
      setTogglingGoalId(null);
    }
  };

  const handleDeleteGoal = async (id: string) => {
    if (deletingGoalId) return;
    setDeletingGoalId(id);
    try {
      await deleteGoal(id);
      setConfirmDeleteId(null);
      toast.info(t.goals.goalDeletedToast);
    } catch {
      toast.error(t.common.error);
    } finally {
      setDeletingGoalId(null);
    }
  };

  const achievementIcons: Record<string, React.ReactNode> = {
    Trophy: <Trophy size={24} />,
    Flame: <Flame size={24} />,
    Zap: <Zap size={24} />,
    Target: <Target size={24} />,
    Award: <Award size={24} />,
    Crown: <Crown size={24} />,
    Gem: <Gem size={24} />,
    Shield: <Shield size={24} />,
  };

  const getLocalizedUnit = (unit: string) => {
    switch (unit) {
      case 'hrs':
        return t.goals.unitHrs;
      case 'streak':
        return t.goals.unitStreak;
      case 'MTTs @ 25%+ ROI':
        return t.goals.unitRoiKing;
      case 'win':
        return t.goals.unitWin;
      case 'MTTs':
        return t.goals.unitMtts;
      default:
        return unit;
    }
  };

  const renderGoalProgressText = (goal: Goal) => {
    if (goal.type === 'time') return `${goal.currentValue.toFixed(1)} / ${goal.targetValue} h`;
    if (goal.type === 'profit' || goal.type === 'bankroll') {
      return `${formatCurrency(goal.currentValue, currency)} / ${formatCurrency(
        goal.targetValue,
        currency
      )}`;
    }
    if (goal.type === 'roi') return `${goal.currentValue.toFixed(1)}% / ${goal.targetValue}%`;
    if (goal.type === 'volume') {
      return `${formatNumber(Math.round(goal.currentValue), 0, locale)} / ${formatNumber(
        goal.targetValue,
        0,
        locale
      )} ${t.goals.unitMtts}`;
    }
    const curDecimals = Number.isInteger(goal.currentValue) ? 0 : 2;
    const tgtDecimals = Number.isInteger(goal.targetValue) ? 0 : 2;
    return `${formatNumber(goal.currentValue, curDecimals, locale)} / ${formatNumber(
      goal.targetValue,
      tgtDecimals,
      locale
    )}`;
  };

  const renderDeadlineText = (daysLeft: number) => {
    if (daysLeft < 0) return t.goals.expiredPaused;
    if (daysLeft === 0) return t.goals.dueToday;
    if (daysLeft === 1) return t.goals.daysRemainingSingular;
    return formatMessage('goals.daysRemaining', { days: daysLeft });
  };

  const renderDeleteControls = (goalId: string) => {
    const isDeletingThis = deletingGoalId === goalId;
    if (confirmDeleteId === goalId) {
      return (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
          <button
            type="button"
            className={styles.deleteGoalBtn}
            disabled={isDeletingThis}
            onClick={() => handleDeleteGoal(goalId)}
            title={t.goals.confirmDelete}
            aria-label={t.common.confirm}
            style={{ color: 'var(--accent-red)', borderColor: 'rgba(239, 68, 68, 0.4)' }}
          >
            <Check size={14} />
          </button>
          <button
            type="button"
            className={styles.actionGoalBtn}
            disabled={isDeletingThis}
            onClick={() => setConfirmDeleteId(null)}
            title={t.common.cancel}
            aria-label={t.common.cancel}
          >
            <X size={14} />
          </button>
        </div>
      );
    }
    return (
      <button
        type="button"
        className={styles.deleteGoalBtn}
        disabled={isDeletingThis}
        onClick={() => setConfirmDeleteId(goalId)}
        title={t.common.delete}
        aria-label={t.common.delete}
      >
        <X size={16} />
      </button>
    );
  };

  const renderGoalCard = (goal: Goal, i: number) => {
    const progress =
      goal.targetValue > 0
        ? Math.min(100, Math.max(0, (goal.currentValue / goal.targetValue) * 100))
        : 0;
    const daysLeft = goal.deadline ? getCalendarDaysRemaining(goal.deadline) : null;
    const isBusy = updatingGoalId === goal.id;
    const draftValue = customDrafts[goal.id] ?? String(goal.currentValue);

    return (
      <div
        key={goal.id}
        className={`${styles.goalCard} ${goal.status === 'paused' ? styles.pausedCard : ''}`}
        style={{
          animationDelay: `${Math.min(i, 10) * 40}ms`,
        }}
      >
        <div className={styles.goalHeader}>
          <div className={styles.goalTypeIcon} data-type={goal.type}>
            {goalTypeOptions.find((o) => o.value === goal.type)?.icon || <Target size={20} />}
          </div>
          <div className={styles.goalInfo}>
            <h3 className={styles.goalTitle}>{goal.title}</h3>
            {goal.description && <p className={styles.goalDesc}>{goal.description}</p>}
            {goal.type === 'roi' && (
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {t.goals.roiSampleNote}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <button
              type="button"
              className={styles.actionGoalBtn}
              disabled={togglingGoalId === goal.id}
              onClick={() => handleTogglePause(goal)}
              title={goal.status === 'paused' ? t.goals.resumeBtn : t.goals.pauseBtn}
              aria-label={goal.status === 'paused' ? t.goals.resumeBtn : t.goals.pauseBtn}
            >
              {goal.status === 'paused' ? <Play size={14} /> : <Pause size={14} />}
            </button>
            <button
              type="button"
              className={styles.actionGoalBtn}
              onClick={() => openEditModal(goal)}
              title={t.goals.editGoal}
              aria-label={t.goals.editGoal}
            >
              <Edit3 size={14} />
            </button>
            {renderDeleteControls(goal.id)}
          </div>
        </div>

        <div className={styles.progressContainer}>
          <div className={styles.progressHeader}>
            <span className={styles.goalProgress}>{renderGoalProgressText(goal)}</span>
            <span className={styles.goalPercent}>{Math.round(progress)}%</span>
          </div>
          <div className={styles.progressBar}>
            <div className={styles.progressFill} style={{ width: `${progress}%` }} />
          </div>
        </div>

        {goal.type === 'custom' && goal.status === 'active' && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              marginTop: '10px',
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {t.goals.logProgress}
            </span>
            <button
              type="button"
              disabled={isBusy || goal.currentValue <= 0}
              aria-label="-1"
              style={{
                background: 'rgba(255,255,255,0.08)',
                border: 'none',
                color: '#fff',
                borderRadius: '4px',
                width: '26px',
                height: '26px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
              onClick={() => handleCustomProgressUpdate(goal.id, Math.max(0, goal.currentValue - 1))}
            >
              <Minus size={14} />
            </button>
            <input
              type="number"
              min="0"
              step="1"
              disabled={isBusy}
              value={draftValue}
              onChange={(e) =>
                setCustomDrafts((prev) => ({ ...prev, [goal.id]: e.target.value }))
              }
              onBlur={() => {
                const parsed = parseFloat(draftValue);
                if (Number.isFinite(parsed) && parsed >= 0 && parsed !== goal.currentValue) {
                  void handleCustomProgressUpdate(goal.id, parsed);
                } else {
                  setCustomDrafts((prev) => ({
                    ...prev,
                    [goal.id]: String(goal.currentValue),
                  }));
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                }
              }}
              aria-label={t.goals.logProgress}
              style={{
                width: '78px',
                minHeight: '36px',
                padding: '4px 8px',
                fontSize: '16px',
                fontFamily: 'var(--font-mono)',
                textAlign: 'center',
              }}
            />
            <button
              type="button"
              disabled={isBusy}
              aria-label="+1"
              style={{
                background: 'rgba(255,255,255,0.08)',
                border: 'none',
                color: '#fff',
                borderRadius: '4px',
                width: '26px',
                height: '26px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
              onClick={() => handleCustomProgressUpdate(goal.id, goal.currentValue + 1)}
            >
              <Plus size={14} />
            </button>
          </div>
        )}

        {daysLeft !== null && (
          <div className={styles.goalFooter}>
            <div
              className={styles.goalDeadline}
              style={
                daysLeft < 0
                  ? {
                      color: 'var(--accent-red)',
                      background: 'rgba(255, 59, 92, 0.1)',
                      borderColor: 'rgba(255, 59, 92, 0.25)',
                    }
                  : undefined
              }
            >
              <Calendar size={14} />
              <span>{renderDeadlineText(daysLeft)}</span>
            </div>
          </div>
        )}
      </div>
    );
  };

  const modalNode =
    showModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            className={styles.modalOverlay}
            onClick={() => {
              if (!isSubmitting) {
                setShowModal(false);
                setEditingGoalId(null);
                setResumeOnEditSave(false);
              }
            }}
            role="dialog"
            aria-modal="true"
            aria-label={editingGoalId ? t.goals.editGoal : t.goals.createGoal}
          >
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <h2>{editingGoalId ? t.goals.editGoal : t.goals.createGoal}</h2>
                <button
                  type="button"
                  disabled={isSubmitting}
                  aria-label={t.common.closeModal}
                  onClick={() => {
                    setShowModal(false);
                    setEditingGoalId(null);
                    setResumeOnEditSave(false);
                  }}
                >
                  <X size={20} />
                </button>
              </div>

              <div className={styles.modalContent}>
                {!editingGoalId && (
                  <>
                    <div className={styles.templatesSection}>
                      <span className={styles.templatesTitle}>
                        <Zap size={16} /> {t.goals.templatesTitle}
                      </span>
                      <div className={styles.templatesGrid}>
                        {goalTemplates.map((template) => (
                          <button
                            type="button"
                            key={template.id}
                            className={styles.templateCard}
                            onClick={() => applyTemplateToForm(template)}
                          >
                            <div className={styles.templateIcon}>{template.icon}</div>
                            <div className={styles.templateInfo}>
                              <span className={styles.templateTitle}>{template.title}</span>
                              <span className={styles.templateDesc}>{template.description}</span>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={styles.formDivider}>{t.goals.orCustomGoal}</div>
                  </>
                )}

                <form id="goalForm" onSubmit={handleSaveGoal} className={styles.form}>
                  <div className={styles.formGroup}>
                    <label>{t.goals.goalTitle}</label>
                    <input
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      required
                      maxLength={120}
                      placeholder={t.goals.titlePlaceholder}
                    />
                  </div>
                  <div className={styles.formGroup}>
                    <label>{t.goals.descriptionLabel}</label>
                    <textarea
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      placeholder={t.goals.optionalDescPlaceholder}
                      maxLength={500}
                      rows={2}
                    />
                  </div>
                  <div className={styles.formRow}>
                    <div className={styles.formGroup}>
                      <label>{t.goals.goalType}</label>
                      <select
                        value={form.type}
                        onChange={(e) => setForm({ ...form, type: e.target.value as GoalType })}
                      >
                        {goalTypeOptions.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className={styles.formGroup}>
                      <label>{t.goals.targetValue}</label>
                      <input
                        type="number"
                        step={form.type === 'volume' ? '1' : '0.01'}
                        min={form.type === 'volume' ? '1' : '0.01'}
                        value={form.targetValue}
                        onChange={(e) => setForm({ ...form, targetValue: e.target.value })}
                        required
                        placeholder="100"
                      />
                    </div>
                  </div>
                  <div className={styles.formGroup}>
                    <label>{t.goals.timeframePresetLabel}</label>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {(
                        [
                          ['today', t.goals.presetToday],
                          ['this_week', t.goals.presetThisWeek],
                          ['this_month', t.goals.presetThisMonth],
                          ['custom', t.goals.presetCustom],
                        ] as const
                      ).map(([presetId, presetLabel]) => (
                        <button
                          key={presetId}
                          type="button"
                          onClick={() => handlePeriodPresetChange(presetId)}
                          style={{
                            padding: '8px 12px',
                            minHeight: '38px',
                            borderRadius: 'var(--radius-md)',
                            fontSize: '12px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            background:
                              form.periodPreset === presetId
                                ? 'var(--accent-blue-bg)'
                                : 'var(--bg-glass)',
                            color:
                              form.periodPreset === presetId
                                ? 'var(--accent-blue)'
                                : 'var(--text-secondary)',
                            border: `1px solid ${
                              form.periodPreset === presetId
                                ? 'var(--accent-blue)'
                                : 'var(--border-primary)'
                            }`,
                          }}
                        >
                          {presetLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className={styles.formRow}>
                    <div className={styles.formGroup}>
                      <label>{t.goals.startDateLabel}</label>
                      <input
                        type="date"
                        value={form.startDate}
                        onChange={(e) =>
                          setForm({ ...form, periodPreset: 'custom', startDate: e.target.value })
                        }
                      />
                    </div>
                    <div className={styles.formGroup}>
                      <label>{t.goals.deadline}</label>
                      <input
                        type="date"
                        min={!editingGoalId || resumeOnEditSave ? todayInputStr : undefined}
                        value={form.deadline}
                        onChange={(e) =>
                          setForm({ ...form, periodPreset: 'custom', deadline: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  {form.type === 'bankroll' && (
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '10px',
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--bg-glass)',
                        border: '1px solid var(--border-primary)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={form.excludeDeposits}
                        onChange={(e) =>
                          setForm({ ...form, excludeDeposits: e.target.checked })
                        }
                        style={{ width: '18px', height: '18px', marginTop: '2px', flexShrink: 0 }}
                      />
                      <span style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                          {t.goals.organicBankrollLabel}
                        </span>
                        <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                          {t.goals.organicBankrollHint}
                        </span>
                      </span>
                    </label>
                  )}
                </form>
              </div>

              <div className={styles.formActions}>
                <button
                  type="button"
                  className={styles.cancelBtn}
                  disabled={isSubmitting}
                  onClick={() => {
                    setShowModal(false);
                    setEditingGoalId(null);
                    setResumeOnEditSave(false);
                  }}
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  form="goalForm"
                  className={styles.submitBtn}
                  disabled={isSubmitting}
                >
                  {isSubmitting
                    ? t.common.loading
                    : editingGoalId
                      ? t.goals.updateGoalBtn
                      : t.goals.createGoal}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className={styles.pageContainer}>
      <div className="page-header">
        <h1 className="page-title">{t.goals.title}</h1>
        <button type="button" className={styles.addBtn} onClick={openCreateModal}>
          <Plus size={18} /> {t.goals.createGoal}
        </button>
      </div>

      {/* Active Goals */}
      <h2 className={styles.sectionTitle} style={{ display: 'flex', alignItems: 'center' }}>
        {t.goals.activeGoals} ({activeGoals.length})
        <UITooltip content={t.tooltips.activeGoals} position="right" />
      </h2>
      <div className={styles.goalsGrid}>
        {activeGoals.length === 0 ? (
          <div className={styles.empty}>
            <Target size={48} style={{ color: 'var(--accent-blue)' }} />
            <h3>{t.goals.noGoals}</h3>
            <p>{t.goals.setGoals}</p>
          </div>
        ) : (
          activeGoals.map((goal, i) => renderGoalCard(goal, i))
        )}
      </div>

      {/* Paused Goals */}
      {pausedGoals.length > 0 && (
        <>
          <div className={styles.sectionHeader}>
            <Pause size={22} style={{ color: 'var(--accent-gold)' }} />
            <h2 className={styles.sectionTitle}>
              {t.goals.pausedGoals} ({pausedGoals.length})
            </h2>
          </div>
          <div className={styles.goalsGrid}>
            {pausedGoals.map((goal, i) => renderGoalCard(goal, i))}
          </div>
        </>
      )}

      {/* Completed Goals */}
      {completedGoals.length > 0 && (
        <>
          <div className={styles.sectionHeader}>
            <CheckCircle2 size={24} style={{ color: 'var(--accent-green)' }} />
            <h2 className={styles.sectionTitle}>
              {t.goals.completedGoals} ({completedGoals.length})
            </h2>
          </div>
          <div className={styles.goalsGrid}>
            {completedGoals.map((goal, i) => (
              <div
                key={goal.id}
                className={`${styles.goalCard} ${styles.completedCard}`}
                style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
              >
                <div className={styles.goalHeader}>
                  <CheckCircle2 size={24} className={styles.goalIconDone} />
                  <div className={styles.goalInfo}>
                    <h3 className={styles.goalTitle}>{goal.title}</h3>
                    <p className={styles.goalDesc}>
                      {renderGoalProgressText(goal)}
                      {goal.completedAt
                        ? ` · ${t.goals.completedOn} ${formatDate(goal.completedAt, locale)}`
                        : ''}
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    <button
                      type="button"
                      className={styles.actionGoalBtn}
                      onClick={() => handleRepeatGoal(goal)}
                      title={t.goals.repeatGoalBtn}
                      aria-label={t.goals.repeatGoalBtn}
                    >
                      <RotateCcw size={14} />
                    </button>
                    {renderDeleteControls(goal.id)}
                  </div>
                </div>
                <div className={styles.progressContainer}>
                  <div className={styles.progressBar}>
                    <div className={styles.progressFillDone} style={{ width: '100%' }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Expired / Failed Goals */}
      {failedGoals.length > 0 && (
        <>
          <div className={styles.sectionHeader}>
            <AlertCircle size={22} style={{ color: 'var(--accent-red)' }} />
            <h2 className={styles.sectionTitle}>
              {t.goals.failedGoals} ({failedGoals.length})
            </h2>
          </div>
          <div className={styles.goalsGrid}>
            {failedGoals.map((goal, i) => (
              <div
                key={goal.id}
                className={styles.goalCard}
                style={{
                  animationDelay: `${Math.min(i, 10) * 40}ms`,
                  borderColor: 'rgba(255, 59, 92, 0.35)',
                }}
              >
                <div className={styles.goalHeader}>
                  <AlertCircle size={22} style={{ color: 'var(--accent-red)', flexShrink: 0 }} />
                  <div className={styles.goalInfo}>
                    <h3 className={styles.goalTitle}>{goal.title}</h3>
                    <p className={styles.goalDesc}>
                      {renderGoalProgressText(goal)}
                      {goal.deadline
                        ? ` · ${t.goals.expiredOn} ${formatDate(goal.deadline, locale)}`
                        : ''}
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button
                      type="button"
                      className={styles.actionGoalBtn}
                      onClick={() => handleRepeatGoal(goal)}
                      title={t.goals.repeatGoalBtn}
                      aria-label={t.goals.repeatGoalBtn}
                    >
                      <RotateCcw size={14} />
                    </button>
                    <button
                      type="button"
                      className={styles.actionGoalBtn}
                      onClick={() => openEditModal(goal)}
                      title={t.goals.editGoal}
                      aria-label={t.goals.editGoal}
                    >
                      <Edit3 size={14} />
                    </button>
                    {renderDeleteControls(goal.id)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Unlocked Achievements */}
      <div className={styles.sectionHeader}>
        <Trophy size={24} style={{ color: 'var(--accent-gold)' }} />
        <h2 className={styles.sectionTitle}>
          {t.goals.achievements} ({unlockedAchievements.length}/{ACHIEVEMENT_DEFINITIONS.length})
        </h2>
      </div>

      {unlockedAchievements.length > 0 && (
        <div className={styles.achievementsGrid}>
          {unlockedAchievements.map((ach, i) => (
            <div
              key={ach.id}
              className={`${styles.achCard} ${styles.achUnlocked}`}
              style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}
            >
              <div className={styles.achIconWrap}>
                {achievementIcons[ach.icon] || <Trophy size={24} />}
              </div>
              <span className={styles.achTitle}>{ach.title}</span>
              <span className={styles.achDesc}>{ach.description}</span>
              {ach.unlockedAt && (
                <span className={styles.achDate}>🏅 {formatDate(ach.unlockedAt, locale)}</span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Locked Achievements */}
      {lockedAchievements.length > 0 && (
        <>
          <h3
            className={styles.sectionTitle}
            style={{
              fontSize: 'var(--text-sm)',
              color: 'var(--text-muted)',
              marginBottom: 'var(--space-4)',
            }}
          >
            {t.goals.inProgressAchievements} ({lockedAchievements.length})
          </h3>
          <div className={styles.achievementsGrid}>
            {lockedAchievements.map((def, i) => {
              const rawCurrent = Math.max(0, def.getValue(stats));
              const pct = Math.min(100, Math.round((rawCurrent / def.target) * 100));
              const isCurrencyUnit = def.unit === 'profit' || def.unit === '€';
              const displayCurrent = isCurrencyUnit
                ? formatCurrency(rawCurrent, currency)
                : def.unit === 'hrs'
                  ? `${rawCurrent.toFixed(1)}`
                  : `${Math.floor(rawCurrent)}`;
              const displayTarget = isCurrencyUnit
                ? formatCurrency(def.target, currency)
                : `${def.target} ${getLocalizedUnit(def.unit)}`;

              return (
                <div
                  key={def.id}
                  className={`${styles.achCard} ${styles.achLocked}`}
                  style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}
                >
                  <div className={styles.achIconWrapLocked}>
                    {achievementIcons[def.icon] || <Lock size={20} />}
                  </div>
                  <span className={styles.achTitle}>{def.name}</span>
                  <span className={styles.achDesc}>{def.description}</span>
                  {def.id === 'roi_king' && stats.totalTournaments >= 50 && stats.roi < 25 && (
                    <span style={{ fontSize: '11px', color: 'var(--accent-gold)', marginTop: '4px' }}>
                      {formatMessage('goals.roiKingNeedRoiHint', { target: 25 })}
                    </span>
                  )}
                  <div style={{ width: '100%', marginTop: 'auto', paddingTop: '10px' }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '11px',
                        fontFamily: 'var(--font-mono)',
                        color: 'var(--text-secondary)',
                        marginBottom: '4px',
                      }}
                    >
                      <span>
                        {displayCurrent} / {displayTarget}
                      </span>
                      <span style={{ color: 'var(--accent-blue)' }}>{pct}%</span>
                    </div>
                    <div
                      style={{
                        width: '100%',
                        height: '5px',
                        background: 'rgba(255,255,255,0.06)',
                        borderRadius: '3px',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          background: 'var(--gradient-primary)',
                          transition: 'width 0.3s ease',
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {modalNode}
    </div>
  );
}
