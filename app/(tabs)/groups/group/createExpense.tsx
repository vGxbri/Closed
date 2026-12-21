/**
 * Registrar gasto compartido
 * Alta de un gasto con división entre miembros del grupo.
 */
import { Ionicons } from "@expo/vector-icons";
import { BlurTargetView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  View,
} from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import {
  ExpenseSection,
  ROW_SEPARATOR_INSET,
  RowSeparator,
} from "@/components/expenses/ExpenseRows";
import { CircleButton } from "@/components/ui/CircleButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CTAButton } from "@/components/ui/CTAButton";
import { KeyboardFooter } from "@/components/ui/KeyboardFooter";
import { MenuOption, OptionsMenu } from "@/components/ui/OptionsMenu";
import { StepTitle } from "@/components/ui/StepTitle";
import { getAvatarSeed, UserAvatar } from "@/components/ui/UserAvatar";
import { useAuth, useGroup } from "@/hooks";
import { currencyBeforeAmount, decimalSeparator } from "@/lib/format";
import { formatCents } from "@/lib/sharedExpenses";
import { getMemberAvatarUrl, getMemberDisplayName } from "@/lib/memberProfile";
import { sharedExpensesService } from "@/services/sharedExpenses.service";
import { GroupMemberView } from "@/types/database";
import { t } from "@/lib/i18n";

// Solo cifras y un separador decimal (el del idioma) con dos decimales como mucho;
// el punto y la coma valen los dos
function sanitizeAmount(text: string): string {
  const separator = decimalSeparator();
  const normalized = text.replace(/[.,]/g, separator).replace(/[^\d.,]/g, "");
  const [whole, ...rest] = normalized.split(separator);
  const integer = whole.replace(/^0+(?=\d)/, "").slice(0, 7);
  if (rest.length === 0) return integer;
  return `${integer || "0"}${separator}${rest.join("").slice(0, 2)}`;
}

interface MemberRowProps {
  member: GroupMemberView;
  label: string;
  /** Texto gris a la derecha, como la parte que le toca. */
  detail?: string;
  selected: boolean;
  onPress: (userId: string) => void;
}

const SplitMemberRow = React.memo<MemberRowProps>(
  ({ member, label, detail, selected, onPress }) => {
    const theme = useTheme();

    return (
      <Pressable
        onPress={() => onPress(member.user_id)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={detail ? `${label}, ${detail}` : label}
        style={({ pressed }) => [styles.row, { opacity: pressed ? 0.55 : 1 }]}
      >
        <UserAvatar
          uri={getMemberAvatarUrl(member)}
          name={getMemberDisplayName(member)}
          seed={getAvatarSeed(member.user_id, member.group_id)}
          size={36}
        />
        <Text
          style={[styles.rowTitle, { color: theme.colors.onSurface }]}
          numberOfLines={1}
        >
          {label}
        </Text>
        {detail && (
          <Text
            style={[styles.rowDetail, { color: theme.colors.onSurfaceVariant }]}
          >
            {detail}
          </Text>
        )}
        <Ionicons
          name={selected ? "checkmark-circle" : "ellipse-outline"}
          size={24}
          color={selected ? theme.colors.primary : theme.colors.outline}
        />
      </Pressable>
    );
  },
);

SplitMemberRow.displayName = "SplitMemberRow";

export default function CreateExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const backgroundRef = useRef(null);
  const descriptionRef = useRef<TextInputInstance>(null);

  const { user } = useAuth();
  const { group } = useGroup(id);
  const activeMembers: GroupMemberView[] = useMemo(
    () => (group?.members || []).filter((m) => m.is_active),
    [group?.members],
  );

  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  // Mientras no se elija otra cosa, paga quien registra el gasto y se divide entre todos.
  // Se deriva en cada render porque los miembros llegan después de abrir la pantalla.
  const [chosenPayer, setPaidBy] = useState<string | null>(null);
  const paidBy = chosenPayer ?? user?.id ?? "";
  const [chosenSplitIds, setChosenSplitIds] = useState<Set<string> | null>(
    null,
  );
  const selectedSplitIds = useMemo(
    () => chosenSplitIds ?? new Set(activeMembers.map((m) => m.user_id)),
    [chosenSplitIds, activeMembers],
  );
  const [isSaving, setIsSaving] = useState(false);
  const [payerMenuVisible, setPayerMenuVisible] = useState(false);
  const [errorVisible, setErrorVisible] = useState(false);

  const nameOf = useCallback(
    (member: GroupMemberView) =>
      member.user_id === user?.id
        ? `${getMemberDisplayName(member)} ${t("common.youParenthesis")}`
        : getMemberDisplayName(member),
    [user?.id],
  );

  const handleToggleSplit = useCallback(
    (userId: string) => {
      Haptics.selectionAsync();
      setChosenSplitIds((prev) => {
        const current = prev ?? new Set(activeMembers.map((m) => m.user_id));
        const next = new Set(current);
        if (next.has(userId)) {
          // Siempre queda al menos una persona en el reparto
          if (next.size <= 1) return current;
          next.delete(userId);
        } else {
          next.add(userId);
        }
        return next;
      });
    },
    [activeMembers],
  );

  const allSelected =
    activeMembers.length > 0 &&
    activeMembers.every((m) => selectedSplitIds.has(m.user_id));

  const amountCents = useMemo(() => {
    const parsed = parseFloat(amount.replace(",", "."));
    if (isNaN(parsed) || parsed <= 0) return 0;
    return Math.round(parsed * 100);
  }, [amount]);

  const perPersonCents = useMemo(() => {
    if (amountCents === 0 || selectedSplitIds.size === 0) return 0;
    return Math.floor(amountCents / selectedSplitIds.size);
  }, [amountCents, selectedSplitIds.size]);

  const payer = activeMembers.find((m) => m.user_id === paidBy);
  const canSave =
    amountCents > 0 &&
    description.trim().length > 0 &&
    selectedSplitIds.size > 0 &&
    !!paidBy;

  const handleSave = useCallback(async () => {
    if (!canSave || !id) return;

    try {
      setIsSaving(true);
      Keyboard.dismiss();

      await sharedExpensesService.createExpense({
        group_id: id,
        amount_cents: amountCents,
        description: description.trim(),
        paid_by: paidBy,
        split_user_ids: Array.from(selectedSplitIds),
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch {
      setErrorVisible(true);
    } finally {
      setIsSaving(false);
    }
  }, [canSave, description, paidBy, selectedSplitIds, amountCents, id, router]);

  const payerOptions: MenuOption[] = activeMembers.map((member) => ({
    label: nameOf(member),
    icon: member.user_id === paidBy ? "checkmark-circle" : "ellipse-outline",
    action: () => setPaidBy(member.user_id),
  }));

  const splitFooter =
    amountCents > 0
      ? t("expenses.form.perPerson", {
          amount: formatCents(perPersonCents),
          count: selectedSplitIds.size,
        })
      : t("expenses.form.splitHint");

  return (
    <>
      <BlurTargetView
        ref={backgroundRef}
        style={[styles.container, { backgroundColor: theme.colors.background }]}
      >
        <SafeAreaView style={styles.container} edges={["top", "left", "right"]}>
          <View style={styles.topBar}>
            <CircleButton
              icon="close"
              label={t("common.close")}
              onPress={() => router.back()}
            />
          </View>

          {/* El margen inferior va aquí y no en SafeAreaView: el pie lo descuenta
              al subir con el teclado y los dos valores deben coincidir */}
          <View style={[styles.container, { marginBottom: insets.bottom }]}>
            <ScrollView
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.titleWrapper}>
                <StepTitle
                  main={t("award.create.titleMain")}
                  accent={t("expenses.form.titleAccent")}
                />
              </View>

              {/* Importe grande y, debajo, en qué se ha gastado */}
              <Animated.View entering={FadeInDown.duration(400).delay(40)}>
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
                  <View
                    style={[
                      styles.amountRow,
                      // En inglés el euro va delante: "€12.50"
                      currencyBeforeAmount() && styles.amountRowCurrencyFirst,
                    ]}
                  >
                    <View style={styles.amountField}>
                      {/* «0,00» dibujado aparte: el placeholder de iOS no respeta la fuente
                          personalizada a este tamaño y queda descolocado respecto al número */}
                      {amount === "" && (
                        <View
                          pointerEvents="none"
                          style={styles.amountPlaceholder}
                          accessibilityElementsHidden
                          importantForAccessibility="no-hide-descendants"
                        >
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.amountText,
                              { color: theme.colors.onSurfaceVariant },
                            ]}
                          >
                            {`0${decimalSeparator()}00`}
                          </Text>
                        </View>
                      )}
                      <TextInput
                        accessibilityLabel={t("expenses.form.amountLabel")}
                        value={amount}
                        onChangeText={(text) => setAmount(sanitizeAmount(text))}
                        keyboardType="decimal-pad"
                        selectionColor={theme.colors.primary}
                        style={[
                          styles.amountText,
                          styles.amountInput,
                          { color: theme.colors.onSurface },
                        ]}
                      />
                    </View>
                    <Text
                      style={[
                        styles.amountCurrency,
                        { color: theme.colors.onSurfaceVariant },
                      ]}
                      accessibilityElementsHidden
                      importantForAccessibility="no"
                    >
                      €
                    </Text>
                  </View>
                  <RowSeparator inset={18} />
                  <TextInput
                    ref={descriptionRef}
                    accessibilityLabel={t("expenses.form.descriptionLabel")}
                    placeholder={t("expenses.form.descriptionPlaceholder")}
                    placeholderTextColor={theme.colors.onSurfaceVariant}
                    value={description}
                    onChangeText={setDescription}
                    maxLength={100}
                    returnKeyType="done"
                    selectionColor={theme.colors.primary}
                    style={[
                      styles.descriptionInput,
                      { color: theme.colors.onSurface },
                    ]}
                  />
                </SquircleView>
              </Animated.View>

              <ExpenseSection title={t("expenses.form.paidBy")} delay={100}>
                <Pressable
                  onPress={() => {
                    Keyboard.dismiss();
                    setPayerMenuVisible(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t("expenses.form.paidByName", {
                    name: payer ? nameOf(payer) : t("expenses.form.nobody"),
                  })}
                  accessibilityHint={t("expenses.form.choosePayerHint")}
                  style={({ pressed }) => [
                    styles.row,
                    { opacity: pressed ? 0.55 : 1 },
                  ]}
                >
                  {payer && (
                    <UserAvatar
                      uri={getMemberAvatarUrl(payer)}
                      name={getMemberDisplayName(payer)}
                      seed={getAvatarSeed(payer.user_id, payer.group_id)}
                      size={36}
                    />
                  )}
                  <Text
                    style={[styles.rowTitle, { color: theme.colors.onSurface }]}
                    numberOfLines={1}
                  >
                    {payer ? nameOf(payer) : t("expenses.form.choosePayer")}
                  </Text>
                  <Ionicons
                    name="chevron-expand"
                    size={20}
                    color={theme.colors.onSurfaceVariant}
                  />
                </Pressable>
              </ExpenseSection>

              <ExpenseSection
                title={t("expenses.form.splitBetween")}
                footer={splitFooter}
                delay={160}
                action={
                  !allSelected &&
                  activeMembers.length > 1 && (
                    <Pressable
                      onPress={() => setChosenSplitIds(null)}
                      accessibilityRole="button"
                      accessibilityLabel={t("expenses.form.splitAll")}
                      hitSlop={12}
                    >
                      <Text
                        style={[
                          styles.sectionAction,
                          { color: theme.colors.primary },
                        ]}
                      >
                        {t("agenda.form.all")}
                      </Text>
                    </Pressable>
                  )
                }
              >
                {activeMembers.map((member, index) => {
                  const selected = selectedSplitIds.has(member.user_id);
                  return (
                    <React.Fragment key={member.user_id}>
                      {index > 0 && (
                        <RowSeparator inset={ROW_SEPARATOR_INSET} />
                      )}
                      <SplitMemberRow
                        member={member}
                        label={nameOf(member)}
                        detail={
                          selected && amountCents > 0
                            ? formatCents(perPersonCents)
                            : undefined
                        }
                        selected={selected}
                        onPress={handleToggleSplit}
                      />
                    </React.Fragment>
                  );
                })}
              </ExpenseSection>
            </ScrollView>

            {/* El botón se queda pegado encima del teclado; lo de arriba se desplaza si no cabe */}
            <KeyboardFooter>
              <CTAButton
                title={t("expenses.form.save")}
                loadingText="Guardando..."
                iconName="checkmark"
                onPress={handleSave}
                loading={isSaving}
                disabled={!canSave}
                backgroundColor={
                  canSave ? theme.colors.primary : theme.colors.surfaceVariant
                }
                textColor={
                  canSave
                    ? theme.colors.onPrimary
                    : theme.colors.onSurfaceVariant
                }
              />
            </KeyboardFooter>
          </View>
        </SafeAreaView>
      </BlurTargetView>

      <OptionsMenu
        visible={payerMenuVisible}
        title={t("expenses.form.whoPaid")}
        options={payerOptions}
        onDismiss={() => setPayerMenuVisible(false)}
        blurTarget={backgroundRef}
      />

      <ConfirmDialog
        visible={errorVisible}
        title={t("expenses.form.saveFailed")}
        message={t("errors.checkConnection")}
        type="error"
        onCancel={() => setErrorVisible(false)}
        showCancel={false}
        confirmText="OK"
        onConfirm={() => setErrorVisible(false)}
        blurTargetRef={backgroundRef}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: "row",
    paddingHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
  },
  content: {
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  // El título compartido trae su propio margen lateral
  titleWrapper: {
    marginHorizontal: -24,
    marginBottom: 12,
  },

  group: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  amountRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 6,
    gap: 8,
  },
  amountRowCurrencyFirst: {
    flexDirection: "row-reverse",
  },
  // Sin lineHeight: en un campo de una línea iOS la usa para desplazar el texto y lo recorta por arriba
  amountField: {
    flex: 1,
    height: 64,
    justifyContent: "center",
  },
  amountPlaceholder: {
    ...StyleSheet.absoluteFill,
    justifyContent: "center",
  },
  amountText: {
    fontFamily: "Archivo-Bold",
    fontSize: 40,
    fontVariant: ["tabular-nums"],
  },
  amountInput: {
    height: 64,
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
  amountCurrency: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 28,
  },
  descriptionInput: {
    fontFamily: "Archivo-Regular",
    fontSize: 16,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },

  sectionAction: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 15,
  },

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  rowTitle: {
    flex: 1,
    fontFamily: "Archivo-SemiBold",
    fontSize: 16,
  },
  rowDetail: {
    fontFamily: "Archivo-Regular",
    fontSize: 14,
    fontVariant: ["tabular-nums"],
  },
});
