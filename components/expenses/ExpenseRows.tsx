/**
 * Filas de gastos compartidos
 * Bloques agrupados al estilo de iOS para la lista de gastos, los saldos y los pagos pendientes.
 */

import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";

import { getAvatarSeed, UserAvatar } from "@/components/ui/UserAvatar";
import { useWidgetTone, WidgetWatermark } from "@/components/widgets/visuals";
import { DebtTransfer, formatCents, MemberBalance } from "@/lib/sharedExpenses";
import { getMemberAvatarUrl, getMemberDisplayName } from "@/lib/memberProfile";
import { GroupMemberView, SharedExpenseWithDetails } from "@/types/database";
import { t } from "@/lib/i18n";

const AVATAR_SIZE = 36;
const PAIR_AVATAR_SIZE = 26;
// El separador nace tras el avatar: margen de la fila + avatar + hueco
export const ROW_SEPARATOR_INSET = 16 + AVATAR_SIZE + 12;

interface ExpenseSectionProps {
  title?: string;
  /** Dato a la derecha del título, como el total del día. */
  aside?: string;
  /** Bot�n a la derecha del t�tulo, en lugar del dato. */
  action?: React.ReactNode;
  /** Texto de ayuda bajo el bloque, como los pies de sección de iOS. */
  footer?: string;
  delay?: number;
  children: React.ReactNode;
}

// Sección: título, bloque agrupado con las filas y pie opcional
export function ExpenseSection({
  title,
  aside,
  action,
  footer,
  delay = 0,
  children,
}: ExpenseSectionProps) {
  const theme = useTheme();

  return (
    <Animated.View
      entering={FadeInDown.duration(350).delay(delay)}
      style={styles.section}
    >
      {title && (
        <View style={styles.sectionHeader}>
          <Text
            accessibilityRole="header"
            style={[
              styles.sectionTitle,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {title}
          </Text>
          {action}
          {!action && aside && (
            <Text
              style={[
                styles.sectionAside,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {aside}
            </Text>
          )}
        </View>
      )}
      <SquircleView
        style={[
          styles.group,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.outlineVariant,
          },
        ]}
        cornerSmoothing={1}
      >
        {children}
      </SquircleView>
      {footer && (
        <Text
          style={[
            styles.sectionFooter,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {footer}
        </Text>
      )}
    </Animated.View>
  );
}

export function RowSeparator({
  inset = ROW_SEPARATOR_INSET,
}: {
  inset?: number;
}) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.separator,
        { backgroundColor: theme.colors.outlineVariant, marginLeft: inset },
      ]}
    />
  );
}

/** Nombre de un miembro en el grupo, o «tú» si es quien mira la pantalla. */
export function memberName(
  members: GroupMemberView[],
  userId: string,
  currentUserId?: string,
  fallback = t("common.someone"),
): string {
  if (userId === currentUserId) return t("common.you");
  const member = members.find((m) => m.user_id === userId);
  return member ? getMemberDisplayName(member) : fallback;
}

function MemberAvatar({
  members,
  userId,
  groupId,
  fallbackName,
  fallbackUri,
  size = AVATAR_SIZE,
}: {
  members: GroupMemberView[];
  userId: string;
  groupId: string;
  fallbackName?: string;
  fallbackUri?: string | null;
  size?: number;
}) {
  const member = members.find((m) => m.user_id === userId);

  return (
    <UserAvatar
      uri={member ? getMemberAvatarUrl(member) : (fallbackUri ?? null)}
      name={member ? getMemberDisplayName(member) : (fallbackName ?? "?")}
      seed={getAvatarSeed(userId, groupId)}
      size={size}
    />
  );
}

interface ExpenseRowProps {
  expense: SharedExpenseWithDetails;
  members: GroupMemberView[];
  currentUserId?: string;
  onPress: (expense: SharedExpenseWithDetails) => void;
}

// Parte de un gasto que le toca a una persona: el reparto de los céntimos sobrantes
// sigue el mismo orden que el cálculo de saldos
function shareOf(expense: SharedExpenseWithDetails, userId?: string) {
  const index = expense.splits.findIndex((s) => s.user_id === userId);
  if (index < 0) return null;
  const count = expense.splits.length;
  const perPerson = Math.floor(expense.amount_cents / count);
  const remainder = expense.amount_cents - perPerson * count;
  return perPerson + (index < remainder ? 1 : 0);
}

export const ExpenseRow = React.memo<ExpenseRowProps>(
  ({ expense, members, currentUserId, onPress }) => {
    const theme = useTheme();

    const isMine = expense.paid_by === currentUserId;
    const payerName = isMine
      ? t("common.you")
      : memberName(
          members,
          expense.paid_by,
          currentUserId,
          expense.payer?.display_name || t("common.someone"),
        );
    const splitCount = expense.splits.length;
    const myShare = shareOf(expense, currentUserId);

    const meta = `${
      isMine
        ? t("expenses.row.youPaid")
        : t("expenses.form.paidByName", { name: payerName })
    } · ${t("expenses.row.people", { count: splitCount })}`;

    return (
      <Pressable
        onPress={() => onPress(expense)}
        onLongPress={() => onPress(expense)}
        accessibilityRole="button"
        accessibilityLabel={`${expense.description}, ${formatCents(expense.amount_cents)}. ${meta}${
          myShare !== null
            ? `. ${t("expenses.row.yourShare", { amount: formatCents(myShare) })}`
            : ""
        }`}
        accessibilityHint={t("expenses.row.optionsHint")}
        style={({ pressed }) => [styles.row, { opacity: pressed ? 0.55 : 1 }]}
      >
        <MemberAvatar
          members={members}
          userId={expense.paid_by}
          groupId={expense.group_id}
          fallbackName={payerName}
          fallbackUri={expense.payer?.avatar_url}
        />

        <View style={styles.rowText}>
          <Text
            style={[styles.rowTitle, { color: theme.colors.onSurface }]}
            numberOfLines={1}
          >
            {expense.description}
          </Text>
          <Text
            style={[
              styles.rowSubtitle,
              { color: theme.colors.onSurfaceVariant },
            ]}
            numberOfLines={1}
          >
            {meta}
          </Text>
        </View>

        <View style={styles.rowAmountBlock}>
          <Text style={[styles.rowAmount, { color: theme.colors.onSurface }]}>
            {formatCents(expense.amount_cents)}
          </Text>
          {myShare !== null && (
            <Text
              style={[
                styles.rowSubtitle,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {t("expenses.row.yourShareShort", {
                amount: formatCents(myShare),
              })}
            </Text>
          )}
        </View>
      </Pressable>
    );
  },
);

ExpenseRow.displayName = "ExpenseRow";

interface BalanceRowProps {
  member: GroupMemberView;
  balance: MemberBalance | undefined;
  isMe: boolean;
}

export const BalanceRow = React.memo<BalanceRowProps>(
  ({ member, balance, isMe }) => {
    const theme = useTheme();
    const green = useWidgetTone("green");

    const net = balance?.netBalance ?? 0;
    const status =
      net > 0
        ? isMe
          ? t("expenses.youAreOwed")
          : t("expenses.row.isOwed")
        : net < 0
          ? isMe
            ? t("expenses.youOwe")
            : t("expenses.row.owes")
          : t("expenses.row.even");
    const amountColor =
      net > 0
        ? green.text
        : net < 0
          ? theme.colors.error
          : theme.colors.onSurfaceVariant;
    const name = getMemberDisplayName(member);

    return (
      <View
        accessible
        accessibilityLabel={`${name}${isMe ? ` ${t("common.youParenthesis")}` : ""}: ${status}${
          net !== 0 ? ` ${formatCents(Math.abs(net))}` : ""
        }`}
        style={styles.row}
      >
        <MemberAvatar
          members={[member]}
          userId={member.user_id}
          groupId={member.group_id}
        />
        <View style={styles.rowText}>
          <Text
            style={[styles.rowTitle, { color: theme.colors.onSurface }]}
            numberOfLines={1}
          >
            {name}
            {isMe ? ` ${t("common.youParenthesis")}` : ""}
          </Text>
          <Text
            style={[
              styles.rowSubtitle,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {status}
          </Text>
        </View>
        <Text style={[styles.rowAmount, { color: amountColor }]}>
          {net > 0 ? "+" : ""}
          {formatCents(net)}
        </Text>
      </View>
    );
  },
);

BalanceRow.displayName = "BalanceRow";

interface SettlementRowProps {
  debt: DebtTransfer;
  members: GroupMemberView[];
  groupId: string;
  currentUserId?: string;
  canSettle: boolean;
  isSettling: boolean;
  onSettle: (debt: DebtTransfer) => void;
}

export const SettlementRow = React.memo<SettlementRowProps>(
  ({
    debt,
    members,
    groupId,
    currentUserId,
    canSettle,
    isSettling,
    onSettle,
  }) => {
    const theme = useTheme();
    const green = useWidgetTone("green");

    const fromName = memberName(members, debt.fromUserId, currentUserId);
    const toName = memberName(members, debt.toUserId, currentUserId);
    const title =
      debt.fromUserId === currentUserId
        ? t("expenses.row.youPay", { to: toName })
        : debt.toUserId === currentUserId
          ? t("expenses.row.paysYou", { from: fromName })
          : t("expenses.row.pays", { from: fromName, to: toName });
    const amount = formatCents(debt.amountCents);

    return (
      <View style={styles.row}>
        {/* Los dos avatares se solapan: quien paga delante, quien cobra detrás */}
        <View
          style={styles.avatarPair}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <View style={styles.avatarBack}>
            <MemberAvatar
              members={members}
              userId={debt.toUserId}
              groupId={groupId}
              size={PAIR_AVATAR_SIZE}
            />
          </View>
          <View
            style={[styles.avatarFront, { borderColor: theme.colors.surface }]}
          >
            <MemberAvatar
              members={members}
              userId={debt.fromUserId}
              groupId={groupId}
              size={PAIR_AVATAR_SIZE}
            />
          </View>
        </View>

        <View
          style={styles.rowText}
          accessible
          accessibilityLabel={`${title}: ${amount}`}
        >
          <Text
            style={[styles.rowTitle, { color: theme.colors.onSurface }]}
            numberOfLines={2}
          >
            {title}
          </Text>
          <Text style={[styles.rowAmount, { color: green.text }]}>
            {amount}
          </Text>
        </View>

        {canSettle && (
          <Pressable
            onPress={() => onSettle(debt)}
            disabled={isSettling}
            accessibilityRole="button"
            accessibilityLabel={`${t("expenses.markAsPaid")}: ${title}, ${amount}`}
            accessibilityState={{ busy: isSettling }}
            hitSlop={6}
            style={({ pressed }) => [
              styles.settleButton,
              {
                backgroundColor: `${green.accent}1F`,
                opacity: pressed || isSettling ? 0.6 : 1,
              },
            ]}
          >
            <Ionicons name="checkmark" size={16} color={green.text} />
            <Text style={[styles.settleText, { color: green.text }]}>
              {isSettling ? t("expenses.row.saving") : t("expenses.row.paid")}
            </Text>
          </Pressable>
        )}
      </View>
    );
  },
);

SettlementRow.displayName = "SettlementRow";

interface ExpensesEmptyProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message: string;
  children?: React.ReactNode;
}

// Estado vacío: tarjeta neutra con el icono del widget de fondo, como en el inicio del grupo
export function ExpensesEmpty({
  icon,
  title,
  message,
  children,
}: ExpensesEmptyProps) {
  const theme = useTheme();
  const green = useWidgetTone("green");

  return (
    // Mismo margen superior que las secciones y el esqueleto, para que no salte al cargar
    <Animated.View
      entering={FadeInDown.duration(350).delay(80)}
      style={styles.section}
    >
      <SquircleView
        style={[
          styles.group,
          styles.empty,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.outlineVariant,
          },
        ]}
        cornerSmoothing={1}
      >
        <WidgetWatermark icon={icon} color={green.accent} size={120} />
        <Text
          accessibilityRole="header"
          style={[styles.emptyTitle, { color: theme.colors.onSurface }]}
        >
          {title}
        </Text>
        <Text
          style={[
            styles.emptyMessage,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {message}
        </Text>
        {children && <View style={styles.emptyAction}>{children}</View>}
      </SquircleView>
    </Animated.View>
  );
}

// Esqueleto de carga: un bloque agrupado con filas vacías
export function ExpensesSkeleton({ rows = 3 }: { rows?: number }) {
  const theme = useTheme();
  const fill = theme.dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)";

  return (
    <View style={styles.section}>
      <SquircleView
        style={[
          styles.group,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.outlineVariant,
          },
        ]}
        cornerSmoothing={1}
      >
        {Array.from({ length: rows }).map((_, index) => (
          <React.Fragment key={index}>
            {index > 0 && <RowSeparator />}
            <View style={styles.row}>
              <View
                style={[styles.skeletonAvatar, { backgroundColor: fill }]}
              />
              <View style={[styles.rowText, styles.skeletonText]}>
                <View
                  style={[styles.skeletonLine, { backgroundColor: fill }]}
                />
                <View
                  style={[
                    styles.skeletonLine,
                    styles.skeletonLineShort,
                    { backgroundColor: fill },
                  ]}
                />
              </View>
            </View>
          </React.Fragment>
        ))}
      </SquircleView>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 24,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginBottom: 8,
    marginHorizontal: 6,
    gap: 12,
  },
  sectionTitle: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 14,
    letterSpacing: 0.2,
  },
  sectionAside: {
    fontFamily: "Archivo-Medium",
    fontSize: 14,
  },
  sectionFooter: {
    fontFamily: "Archivo-Regular",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 8,
    marginHorizontal: 6,
  },
  group: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  separator: {
    height: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 16,
  },
  rowSubtitle: {
    fontFamily: "Archivo-Regular",
    fontSize: 13,
    lineHeight: 17,
    marginTop: 2,
  },
  rowAmountBlock: {
    alignItems: "flex-end",
  },
  rowAmount: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 16,
    fontVariant: ["tabular-nums"],
  },

  // Ocupa lo mismo que un avatar suelto para que el texto quede alineado con el resto de filas
  avatarPair: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE + 6,
  },
  avatarBack: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  avatarFront: {
    position: "absolute",
    top: 12,
    left: 8,
    borderWidth: 2,
    borderRadius: (PAIR_AVATAR_SIZE + 4) * 0.35,
  },
  settleButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
  },
  settleText: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 14,
  },

  empty: {
    padding: 20,
    paddingTop: 24,
    minHeight: 150,
  },
  emptyTitle: {
    fontFamily: "Archivo-Bold",
    fontSize: 18,
    lineHeight: 23,
    marginRight: 80,
  },
  emptyMessage: {
    fontFamily: "Archivo-Regular",
    fontSize: 15,
    lineHeight: 21,
    marginTop: 6,
    marginRight: 40,
  },
  emptyAction: {
    marginTop: 18,
  },

  skeletonAvatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE * 0.35,
  },
  skeletonText: {
    gap: 8,
  },
  skeletonLine: {
    height: 12,
    borderRadius: 6,
    width: "70%",
  },
  skeletonLineShort: {
    width: "40%",
  },
});
