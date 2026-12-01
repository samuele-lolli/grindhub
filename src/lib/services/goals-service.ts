import { supabase } from '../supabase';
import type { Goal, GoalType, GoalStatus } from '@/types';

/**
 * Service for managing user goals via Supabase.
 * Connects directly to the `goals` table.
 */
export const goalsService = {
  /**
   * Retrieves all goals for a specific user (paginated to prevent silent 1,000-row caps).
   */
  async fetchGoals(userId: string): Promise<Goal[]> {
    const PAGE_SIZE = 1000;
    const allRows: {
      id: string;
      title: string;
      description: string | null;
      type: string;
      target_value: number | string;
      current_value: number | string;
      deadline: string | null;
      status: string;
      start_date?: string | null;
      exclude_deposits?: boolean | null;
      baseline_value?: number | string | null;
      created_at: string;
      completed_at: string | null;
    }[] = [];
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from('goals')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);

      if (error) throw error;
      if (!data || data.length === 0) break;

      allRows.push(...data);
      if (data.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }

    return allRows.map((d) => ({
      id: d.id,
      title: d.title,
      description: d.description || '',
      type: d.type as GoalType,
      targetValue: Number(d.target_value),
      currentValue: Number(d.current_value),
      deadline: d.deadline || '',
      status: d.status as GoalStatus,
      startDate: d.start_date || d.created_at,
      excludeDeposits: d.exclude_deposits ?? true,
      baselineValue: Number(d.baseline_value ?? 0),
      createdAt: d.created_at,
      completedAt: d.completed_at ?? null,
    }));
  },

  /**
   * Creates a new goal for a user. Lets PostgreSQL `DEFAULT NOW()` set `created_at`
   * so client clock skew never breaks period filtering.
   */
  async createGoal(
    userId: string,
    goal: Omit<Goal, 'id' | 'createdAt' | 'completedAt'>,
  ): Promise<Goal> {
    const { data, error } = await supabase
      .from('goals')
      .insert({
        user_id: userId,
        title: goal.title,
        description: goal.description,
        type: goal.type,
        target_value: goal.targetValue,
        current_value: goal.currentValue,
        deadline: goal.deadline || null,
        status: goal.status,
        start_date: goal.startDate || new Date().toISOString(),
        exclude_deposits: goal.excludeDeposits ?? true,
        baseline_value: goal.baselineValue ?? 0,
      })
      .select()
      .single();

    if (error) throw error;

    return {
      id: data.id,
      title: data.title,
      description: data.description || '',
      type: data.type as GoalType,
      targetValue: Number(data.target_value),
      currentValue: Number(data.current_value),
      deadline: data.deadline || '',
      status: data.status as GoalStatus,
      startDate: data.start_date || data.created_at,
      excludeDeposits: data.exclude_deposits ?? true,
      baselineValue: Number(data.baseline_value ?? 0),
      createdAt: data.created_at,
      completedAt: data.completed_at ?? null,
    };
  },

  /**
   * Updates an existing goal. Supports explicitly clearing `completed_at` via `completedAt: null`.
   */
  async updateGoal(id: string, updates: Partial<Goal>): Promise<void> {
    const dbUpdates: Record<string, string | number | boolean | null> = {};
    if (updates.title !== undefined) dbUpdates.title = updates.title;
    if (updates.description !== undefined) dbUpdates.description = updates.description;
    if (updates.type !== undefined) dbUpdates.type = updates.type;
    if (updates.targetValue !== undefined) dbUpdates.target_value = updates.targetValue;
    if (updates.currentValue !== undefined) dbUpdates.current_value = updates.currentValue;
    if (updates.deadline !== undefined) dbUpdates.deadline = updates.deadline || null;
    if (updates.status !== undefined) dbUpdates.status = updates.status;
    if (updates.startDate !== undefined) dbUpdates.start_date = updates.startDate || null;
    if (updates.excludeDeposits !== undefined) dbUpdates.exclude_deposits = updates.excludeDeposits;
    if (updates.baselineValue !== undefined) dbUpdates.baseline_value = updates.baselineValue;
    if ('completedAt' in updates) {
      dbUpdates.completed_at = updates.completedAt ? updates.completedAt : null;
    }

    if (Object.keys(dbUpdates).length === 0) return;

    const { data, error } = await supabase
      .from('goals')
      .update(dbUpdates)
      .eq('id', id)
      .select('id');

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error('Goal not found');
    }
  },

  /**
   * Permanently deletes a goal.
   */
  async deleteGoal(id: string): Promise<void> {
    const { error } = await supabase
      .from('goals')
      .delete()
      .eq('id', id)
      .select('id');

    if (error) throw error;
  },
};
