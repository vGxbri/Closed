/**
 * Hook de gastos compartidos
 * Gastos, liquidaciones y balances calculados por grupo.
 */

import { useState, useCallback, useMemo } from "react";
import { useFocusEffect } from "expo-router/react-navigation";
import { isCached, useCachedState } from "../lib/queryCache";
import { realtimeChannel } from "../lib/realtime";
import { sharedExpensesService } from "../services/sharedExpenses.service";
import {
  SharedExpenseWithDetails,
  SharedExpenseSettlement,
} from "../types/database";
import {
  computeBalances,
  simplifyDebts,
  MemberBalance,
  DebtTransfer,
} from "../lib/sharedExpenses";

// Los gastos guardados se pintan al momento y se refrescan por detrás: el
// esqueleto solo sale la primera vez, sin nada que mostrar
export function useSharedExpenses(groupId: string) {
  const [expenses, setExpenses] = useCachedState<SharedExpenseWithDetails[]>(
    `expenses:${groupId}`,
    [],
  );
  const [settlements, setSettlements] = useCachedState<
    SharedExpenseSettlement[]
  >(`settlements:${groupId}`, []);
  const [isLoading, setIsLoading] = useState(
    () => !isCached(`expenses:${groupId}`),
  );

  const fetchData = useCallback(async () => {
    if (!groupId) return;
    try {
      const [exp, sett] = await Promise.all([
        sharedExpensesService.getExpenses(groupId),
        sharedExpensesService.getSettlements(groupId),
      ]);
      setExpenses(exp);
      setSettlements(sett);
    } catch {
    } finally {
      setIsLoading(false);
    }
  }, [groupId, setExpenses, setSettlements]);

  useFocusEffect(
    useCallback(() => {
      fetchData();

      const channel = realtimeChannel(`shared-expenses-realtime:${groupId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "shared_expenses",
            filter: `group_id=eq.${groupId}`,
          },
          () => {
            fetchData();
          },
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "shared_expense_settlements",
            filter: `group_id=eq.${groupId}`,
          },
          () => {
            fetchData();
          },
        )
        .subscribe();

      return () => {
        channel.unsubscribe();
      };
    }, [fetchData, groupId]),
  );

  const balances: Map<string, MemberBalance> = useMemo(
    () => computeBalances(expenses, settlements),
    [expenses, settlements],
  );

  const debts: DebtTransfer[] = useMemo(
    () => simplifyDebts(balances),
    [balances],
  );

  const totalSpent = useMemo(
    () => expenses.reduce((sum, e) => sum + e.amount_cents, 0),
    [expenses],
  );

  const deleteExpense = useCallback(
    async (expenseId: string) => {
      await sharedExpensesService.deleteExpense(expenseId);
      await fetchData();
    },
    [fetchData],
  );

  const settleDebt = useCallback(
    async (fromUserId: string, toUserId: string, amountCents: number) => {
      await sharedExpensesService.createSettlement(
        groupId,
        fromUserId,
        toUserId,
        amountCents,
      );
      await fetchData();
    },
    [groupId, fetchData],
  );

  return {
    expenses,
    settlements,
    balances,
    debts,
    totalSpent,
    isLoading,
    refetch: fetchData,
    deleteExpense,
    settleDebt,
  };
}
