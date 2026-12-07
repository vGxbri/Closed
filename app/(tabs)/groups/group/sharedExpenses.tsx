/**
 * Gastos compartidos del grupo
 * Resumen de saldos, historial de gastos y pagos pendientes entre miembros.
 */
import { BlurTargetView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  BalanceRow,
  ExpenseRow,
  ExpenseSection,
  ExpensesEmpty,
  ExpensesSkeleton,
  memberName,
  RowSeparator,
  SettlementRow,
} from "@/components/expenses/ExpenseRows";
import { CircleButton } from "@/components/ui/CircleButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CTAButton } from "@/components/ui/CTAButton";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import { MenuOption, OptionsMenu } from "@/components/ui/OptionsMenu";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { StepTitle } from "@/components/ui/StepTitle";
import { useWidgetTone, WidgetWatermark } from "@/components/widgets/visuals";
import { useAuth, useGroup } from "@/hooks";
import { useSharedExpenses } from "@/hooks/useSharedExpenses";
import { DebtTransfer, formatCents } from "@/lib/sharedExpenses";
import { GroupMemberView, SharedExpenseWithDetails } from "@/types/database";

type TabKey = "expenses" | "balances" | "settle";

const TABS: { value: TabKey; label: string }[] = [
  { value: "expenses", label: "Gastos" },
  { value: "balances", label: "Saldos" },
  { value: "settle", label: "Pagos" },
];

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

// Clave del día de un gasto en hora local, para agruparlos
const dayKey = (iso: string) => {
  const date = new Date(iso);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
};

function dayLabel(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (dayKey(iso) === dayKey(today.toISOString())) return "Hoy";
  if (dayKey(iso) === dayKey(yesterday.toISOString())) return "Ayer";

  const label = date.toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(date.getFullYear() !== today.getFullYear()
      ? { year: "numeric" as const }
      : {}),
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

interface DayGroup {
  key: string;
  label: string;
  total: number;
  expenses: SharedExpenseWithDetails[];
}

export default function SharedExpensesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const green = useWidgetTone("green");
  const { showSnackbar } = useSnackbar();
  const { user } = useAuth();

  const backgroundRef = React.useRef(null);

  const [activeTab, setActiveTab] = useState<TabKey>("expenses");
  const [selectedExpense, setSelectedExpense] =
    useState<SharedExpenseWithDetails | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<SharedExpenseWithDetails | null>(null);
  const [settleTarget, setSettleTarget] = useState<DebtTransfer | null>(null);
  const [settlingDebt, setSettlingDebt] = useState<string | null>(null);

  const { group, isAdmin } = useGroup(id);
  const canCreateExpenses =
    isAdmin || (group?.settings?.allow_member_create_expenses ?? true);
  const canSettleExpenses =
    isAdmin || (group?.settings?.allow_member_settle_expenses ?? true);
  const activeMembers: GroupMemberView[] = useMemo(
    () => (group?.members || []).filter((m) => m.is_active),
    [group?.members],
  );

  const {
    expenses,
    balances,
    debts,
    totalSpent,
    isLoading,
    deleteExpense,
    settleDebt,
  } = useSharedExpenses(id);

  const myBalance = (user?.id && balances.get(user.id)?.netBalance) || 0;

  // Gastos agrupados por día, del más reciente al más antiguo
  const dayGroups = useMemo(() => {
    const sorted = [...expenses].sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
    const groups: DayGroup[] = [];
    for (const expense of sorted) {
      const key = dayKey(expense.created_at);
      let day = groups[groups.length - 1];
      if (!day || day.key !== key) {
        day = {
          key,
          label: dayLabel(expense.created_at),
          total: 0,
          expenses: [],
        };
        groups.push(day);
      }
      day.expenses.push(expense);
      day.total += expense.amount_cents;
    }
    return groups;
  }, [expenses]);

  // Quien más tiene que cobrar arriba; quien más debe, abajo
  const sortedMembers = useMemo(
    () =>
      [...activeMembers].sort(
        (a, b) =>
          (balances.get(b.user_id)?.netBalance ?? 0) -
          (balances.get(a.user_id)?.netBalance ?? 0),
      ),
    [activeMembers, balances],
  );

  const handleExpensePress = useCallback(
    (expense: SharedExpenseWithDetails) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setSelectedExpense(expense);
    },
    [],
  );

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await deleteExpense(target.id);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      showSnackbar("Gasto eliminado", "success");
    } catch {
      showSnackbar("No se pudo eliminar el gasto", "error");
    }
  }, [deleteTarget, deleteExpense, showSnackbar]);

  const handleCreatePress = useCallback(() => {
    if (!canCreateExpenses) {
      showSnackbar(
        "Solo los administradores pueden crear gastos en este grupo",
        "info",
      );
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({
      pathname: "/groups/group/createExpense",
      params: { id },
    } as any);
  }, [router, id, canCreateExpenses, showSnackbar]);

  const handleSettleConfirm = useCallback(async () => {
    if (!settleTarget) return;
    const debt = settleTarget;
    setSettleTarget(null);
    const key = `${debt.fromUserId}-${debt.toUserId}`;
    setSettlingDebt(key);
    try {
      await settleDebt(debt.fromUserId, debt.toUserId, debt.amountCents);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showSnackbar("Pago marcado como hecho", "success");
    } catch {
      showSnackbar("No se pudo marcar el pago", "error");
    } finally {
      setSettlingDebt(null);
    }
  }, [settleTarget, settleDebt, showSnackbar]);

  const expenseOptions: MenuOption[] = selectedExpense
    ? [
        {
          label: "Eliminar gasto",
          icon: "trash-outline",
          isDestructive: true,
          action: () => setDeleteTarget(selectedExpense),
        },
      ]
    : [];

  const settleMessage = (() => {
    if (!settleTarget) return "";
    const amount = formatCents(settleTarget.amountCents);
    const from = memberName(activeMembers, settleTarget.fromUserId, user?.id);
    const to = memberName(activeMembers, settleTarget.toUserId, user?.id);
    const sentence =
      settleTarget.fromUserId === user?.id
        ? `Has pagado ${amount} a ${to}.`
        : settleTarget.toUserId === user?.id
          ? `${from} te ha pagado ${amount}.`
          : `${from} ha pagado ${amount} a ${to}.`;
    return `${sentence} Los saldos se actualizarán para todo el grupo.`;
  })();

  const renderExpensesTab = () => {
    if (expenses.length === 0) {
      return (
        <ExpensesEmpty
          icon="wallet-outline"
          title="Sin gastos todavía"
          message="Apuntad lo que paga cada uno y Closed calcula quién debe a quién."
        >
          {canCreateExpenses && (
            <CTAButton
              title="Añadir gasto"
              iconName="add"
              onPress={handleCreatePress}
            />
          )}
        </ExpensesEmpty>
      );
    }

    return dayGroups.map((day, dayIndex) => (
      <ExpenseSection
        key={day.key}
        title={day.label}
        aside={formatCents(day.total)}
        delay={Math.min(dayIndex, 5) * 50}
      >
        {day.expenses.map((expense, index) => (
          <React.Fragment key={expense.id}>
            {index > 0 && <RowSeparator />}
            <ExpenseRow
              expense={expense}
              members={activeMembers}
              currentUserId={user?.id}
              onPress={handleExpensePress}
            />
          </React.Fragment>
        ))}
      </ExpenseSection>
    ));
  };

  const renderBalancesTab = () => {
    if (expenses.length === 0) {
      return (
        <ExpensesEmpty
          icon="stats-chart-outline"
          title="Sin saldos"
          message="Cuando haya gastos, aquí veréis cuánto ha puesto cada uno."
        />
      );
    }

    return (
      <ExpenseSection footer="Lo que cada uno ha pagado menos lo que le toca, contando los pagos ya hechos.">
        {sortedMembers.map((member, index) => (
          <React.Fragment key={member.user_id}>
            {index > 0 && <RowSeparator />}
            <BalanceRow
              member={member}
              balance={balances.get(member.user_id)}
              isMe={member.user_id === user?.id}
            />
          </React.Fragment>
        ))}
      </ExpenseSection>
    );
  };

  const renderSettleTab = () => {
    if (debts.length === 0) {
      return (
        <ExpensesEmpty
          icon="checkmark-done-outline"
          title={expenses.length === 0 ? "Nada que pagar" : "Todo cuadrado"}
          message={
            expenses.length === 0
              ? "Cuando registréis gastos, aquí veréis cómo dejar las cuentas a cero."
              : "Nadie debe nada a nadie."
          }
        />
      );
    }

    return (
      <ExpenseSection
        footer={
          canSettleExpenses
            ? "Es la forma de dejar las cuentas a cero con menos pagos. Márcalo como pagado cuando el dinero haya llegado."
            : "Es la forma de dejar las cuentas a cero con menos pagos. Solo los administradores pueden marcar pagos en este grupo."
        }
      >
        {debts.map((debt, index) => {
          const key = `${debt.fromUserId}-${debt.toUserId}`;
          return (
            <React.Fragment key={key}>
              {index > 0 && <RowSeparator />}
              <SettlementRow
                debt={debt}
                members={activeMembers}
                groupId={id}
                currentUserId={user?.id}
                canSettle={canSettleExpenses}
                isSettling={settlingDebt === key}
                onSettle={setSettleTarget}
              />
            </React.Fragment>
          );
        })}
      </ExpenseSection>
    );
  };

  const balanceLabel =
    myBalance > 0 ? "Te deben" : myBalance < 0 ? "Debes" : "Tu saldo";
  const balanceValue =
    myBalance === 0 ? "Al día" : formatCents(Math.abs(myBalance));
  const totalLabel = `${plural(expenses.length, "gasto", "gastos")} · ${formatCents(totalSpent)} en total`;

  return (
    <>
      <BlurTargetView
        ref={backgroundRef}
        style={[styles.container, { backgroundColor: theme.colors.background }]}
      >
        <ScrollView
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: insets.top + TOP_BAR_HEIGHT,
              paddingBottom: 32 + insets.bottom,
            },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.titleWrapper}>
            <StepTitle main="Gastos" accent="compartidos" />
          </View>

          {/* Resumen: tu saldo, como en la tarjeta del widget en el inicio del grupo */}
          {!isLoading && expenses.length > 0 && (
            <Animated.View entering={FadeInDown.duration(400)}>
              <SquircleView
                accessible
                accessibilityLabel={`${balanceLabel}: ${balanceValue}. ${totalLabel}`}
                style={[
                  styles.summary,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.outlineVariant,
                  },
                ]}
                cornerSmoothing={1}
              >
                <WidgetWatermark
                  icon="wallet-outline"
                  color={green.accent}
                  size={132}
                  wide
                />
                <Text
                  style={[
                    styles.summaryLabel,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                >
                  {balanceLabel}
                </Text>
                <Text
                  style={[
                    styles.summaryValue,
                    {
                      color:
                        myBalance > 0
                          ? green.text
                          : myBalance < 0
                            ? theme.colors.error
                            : theme.colors.onSurface,
                    },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {balanceValue}
                </Text>
                <Text
                  style={[
                    styles.summaryDetail,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                >
                  {totalLabel}
                </Text>
              </SquircleView>
            </Animated.View>
          )}

          <Animated.View
            entering={FadeInDown.duration(400).delay(60)}
            style={styles.tabs}
          >
            <SegmentedControl
              options={TABS}
              value={activeTab}
              onChange={setActiveTab}
            />
          </Animated.View>

          {isLoading ? (
            <ExpensesSkeleton rows={activeTab === "settle" ? 2 : 4} />
          ) : (
            <View>
              {activeTab === "expenses" && renderExpensesTab()}
              {activeTab === "balances" && renderBalancesTab()}
              {activeTab === "settle" && renderSettleTab()}
            </View>
          )}
        </ScrollView>

        <FloatingTopBar
          onBack={() => router.back()}
          right={
            canCreateExpenses ? (
              <CircleButton
                icon="add"
                label="Añadir gasto"
                onPress={handleCreatePress}
              />
            ) : undefined
          }
        />
      </BlurTargetView>

      <OptionsMenu
        visible={!!selectedExpense}
        title={selectedExpense?.description ?? ""}
        options={expenseOptions}
        onDismiss={() => setSelectedExpense(null)}
        blurTarget={backgroundRef}
      />

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Eliminar gasto"
        message={`¿Eliminar «${deleteTarget?.description}»? Los saldos se recalcularán y no se puede deshacer.`}
        type="warning"
        confirmText="Eliminar"
        cancelText="Cancelar"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
        blurTargetRef={backgroundRef}
      />

      <ConfirmDialog
        visible={!!settleTarget}
        title="Marcar como pagado"
        message={settleMessage}
        type="info"
        confirmText="Marcar pagado"
        cancelText="Cancelar"
        onConfirm={handleSettleConfirm}
        onCancel={() => setSettleTarget(null)}
        blurTargetRef={backgroundRef}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 24 },
  // El título compartido trae su propio margen lateral
  titleWrapper: {
    marginHorizontal: -24,
    marginBottom: 12,
  },

  summary: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  summaryLabel: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 14,
  },
  summaryValue: {
    fontFamily: "Archivo-Bold",
    fontSize: 34,
    lineHeight: 42,
    marginTop: 2,
    marginRight: 90,
    fontVariant: ["tabular-nums"],
  },
  summaryDetail: {
    fontFamily: "Archivo-Regular",
    fontSize: 14,
    marginTop: 2,
  },

  tabs: {
    marginTop: 20,
  },
});
