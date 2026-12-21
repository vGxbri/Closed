/**
 * Crear evento
 * Título, lugar y notas, horario con la rueda de fecha de iOS, color e invitados en
 * bloques agrupados. Si es solo informativo no hay invitados ni respuestas. Se abre como hoja modal, igual que crear gasto.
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
  Switch,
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

import { EventChip } from "@/components/agenda/AgendaRows";
import { CircleButton } from "@/components/ui/CircleButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CTAButton } from "@/components/ui/CTAButton";
import { DateTimeRow } from "@/components/ui/DateTimeRow";
import { KeyboardFooter } from "@/components/ui/KeyboardFooter";
import {
  LIST_INFO_SEPARATOR_INSET,
  ListSection,
  ListSeparator,
} from "@/components/ui/ListSection";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { StepTitle } from "@/components/ui/StepTitle";
import { getAvatarSeed, UserAvatar } from "@/components/ui/UserAvatar";
import { useAuth, useGroup } from "@/hooks";
import { getMemberAvatarUrl, getMemberDisplayName } from "@/lib/memberProfile";
import { eventsService } from "@/services/events.service";
import { GroupMemberView } from "@/types/database";
import { getErrorMessage } from "@/lib/errors";
import { t } from "@/lib/i18n";

const COLORS = [
  { value: "#6366F1", key: "indigo" },
  { value: "#EC4899", key: "pink" },
  { value: "#F59E0B", key: "amber" },
  { value: "#10B981", key: "green" },
  { value: "#3B82F6", key: "blue" },
  { value: "#EF4444", key: "red" },
  { value: "#8B5CF6", key: "violet" },
  { value: "#F97316", key: "orange" },
] as const;

const HOUR = 60 * 60 * 1000;

type DateRow = "start" | "end";

const toLocalDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());

// Fecha de fin que se guarda: sin ella si el evento acaba el mismo día y dura todo el día;
// los de varios días enteros acaban al final del último
function buildEndsAtIso(
  startDate: Date,
  endDate: Date,
  isAllDay: boolean,
): string | undefined {
  const startDay = toLocalDay(startDate);
  const endDay = toLocalDay(endDate);
  if (endDay.getTime() <= startDay.getTime()) {
    return isAllDay ? undefined : endDate.toISOString();
  }
  const end = new Date(endDay);
  if (isAllDay) {
    end.setHours(23, 59, 59, 999);
    return end.toISOString();
  }
  return endDate.toISOString();
}

// Hora de inicio por defecto: el día elegido en la agenda, a la siguiente hora en punto
function defaultStart(initial?: string): Date {
  const now = new Date();
  const start = new Date(now);
  start.setHours(now.getHours() + 1, 0, 0, 0);
  if (!initial) return start;

  const day = new Date(initial);
  if (isNaN(day.getTime())) return start;
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    start.getHours(),
    0,
  );
}

interface InviteRowProps {
  member: GroupMemberView;
  selected: boolean;
  onPress: (userId: string) => void;
}

const InviteRow = React.memo<InviteRowProps>(
  ({ member, selected, onPress }) => {
    const theme = useTheme();
    const name = getMemberDisplayName(member);

    return (
      <Pressable
        onPress={() => onPress(member.user_id)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={name}
        style={({ pressed }) => [styles.row, { opacity: pressed ? 0.55 : 1 }]}
      >
        <UserAvatar
          uri={getMemberAvatarUrl(member)}
          name={name}
          seed={getAvatarSeed(member.user_id, member.group_id)}
          size={36}
        />
        <Text
          style={[styles.rowTitle, { color: theme.colors.onSurface }]}
          numberOfLines={1}
        >
          {name}
        </Text>
        <Ionicons
          name={selected ? "checkmark-circle" : "ellipse-outline"}
          size={24}
          color={selected ? theme.colors.primary : theme.colors.outline}
        />
      </Pressable>
    );
  },
);

InviteRow.displayName = "InviteRow";

export default function CreateEventScreen() {
  const { id, date: initialDateStr } = useLocalSearchParams<{
    id: string;
    date?: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { showSnackbar } = useSnackbar();
  const backgroundRef = useRef(null);
  const locationRef = useRef<TextInputInstance>(null);

  const { user } = useAuth();
  const { group } = useGroup(id);
  // Quien crea el evento va siempre: la lista es para invitar al resto
  const otherMembers: GroupMemberView[] = useMemo(
    () =>
      (group?.members || []).filter(
        (m) => m.is_active && m.user_id !== user?.id,
      ),
    [group?.members, user?.id],
  );

  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState<string>(COLORS[0].value);
  const [isAllDay, setIsAllDay] = useState(false);
  const [startDate, setStartDate] = useState(() =>
    defaultStart(initialDateStr),
  );
  const [endDate, setEndDate] = useState(
    () => new Date(defaultStart(initialDateStr).getTime() + 2 * HOUR),
  );
  // En iOS solo una rueda de fecha abierta a la vez, como en Calendario
  const [openRow, setOpenRow] = useState<DateRow | null>(null);
  // Mientras no se toque, se invita a todo el grupo. Se deriva en cada render porque
  // los miembros llegan después de abrir la pantalla.
  const [chosenInvites, setChosenInvites] = useState<Set<string> | null>(null);
  const invited = useMemo(
    () => chosenInvites ?? new Set(otherMembers.map((m) => m.user_id)),
    [chosenInvites, otherMembers],
  );
  const [isInformative, setIsInformative] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const toggleRow = (row: DateRow) => {
    Keyboard.dismiss();
    setOpenRow((prev) => (prev === row ? null : row));
  };

  // Al mover el inicio, el fin se mueve con él y el evento dura lo mismo
  const handleStartChange = (date: Date) => {
    const duration = endDate.getTime() - startDate.getTime();
    setStartDate(date);
    setEndDate(new Date(date.getTime() + Math.max(duration, 0)));
  };

  const handleToggleInvite = useCallback(
    (userId: string) => {
      Haptics.selectionAsync();
      setChosenInvites((prev) => {
        const next = new Set(
          prev ?? new Set(otherMembers.map((m) => m.user_id)),
        );
        if (next.has(userId)) next.delete(userId);
        else next.add(userId);
        return next;
      });
    },
    [otherMembers],
  );

  const allInvited =
    otherMembers.length > 0 &&
    otherMembers.every((m) => invited.has(m.user_id));

  const scheduleError = isAllDay
    ? toLocalDay(endDate) < toLocalDay(startDate)
      ? t("agenda.form.lastDayBeforeFirst")
      : null
    : endDate.getTime() < startDate.getTime()
      ? t("agenda.form.endBeforeStart")
      : null;
  const canCreate = !!title.trim() && !scheduleError;

  const handleCreate = useCallback(async () => {
    if (!canCreate || !id || isCreating) return;

    try {
      setIsCreating(true);
      Keyboard.dismiss();
      await eventsService.createEvent({
        group_id: id,
        title: title.trim(),
        description: description.trim() || undefined,
        location: location.trim() || undefined,
        starts_at: startDate.toISOString(),
        ends_at: buildEndsAtIso(startDate, endDate, isAllDay),
        is_all_day: isAllDay,
        color,
        participant_ids: isInformative ? [] : Array.from(invited),
        is_informative: isInformative,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showSnackbar(t("agenda.form.created"), "success");
      router.back();
    } catch (error) {
      setErrorMessage(getErrorMessage(error, t("errors.checkConnection")));
    } finally {
      setIsCreating(false);
    }
  }, [
    canCreate,
    id,
    isCreating,
    title,
    description,
    location,
    startDate,
    endDate,
    isAllDay,
    color,
    invited,
    isInformative,
    showSnackbar,
    router,
  ]);

  const inviteFooter =
    otherMembers.length === 0
      ? t("agenda.form.nobodyElse")
      : invited.size === 0
        ? t("agenda.form.onlyYou")
        : t("agenda.form.inviteFooter");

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
                  accent={t("agenda.form.titleAccent")}
                />
              </View>

              {/* Título con la ficha del color elegido, lugar y notas */}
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
                  <View style={styles.titleRow}>
                    <EventChip color={color} size={44} />
                    <TextInput
                      accessibilityLabel={t("agenda.form.titleLabel")}
                      placeholder={t("agenda.form.titlePlaceholder")}
                      placeholderTextColor={theme.colors.onSurfaceVariant}
                      value={title}
                      onChangeText={setTitle}
                      onFocus={() => setOpenRow(null)}
                      maxLength={100}
                      autoFocus
                      returnKeyType="next"
                      submitBehavior="submit"
                      onSubmitEditing={() => locationRef.current?.focus()}
                      selectionColor={theme.colors.primary}
                      style={[
                        styles.titleInput,
                        { color: theme.colors.onSurface },
                      ]}
                    />
                  </View>
                  <ListSeparator inset={16} />
                  <View style={styles.fieldRow}>
                    <Ionicons
                      name="location-outline"
                      size={22}
                      color={theme.colors.onSurfaceVariant}
                    />
                    <TextInput
                      ref={locationRef}
                      accessibilityLabel={t("agenda.event.place")}
                      placeholder={t("agenda.form.placePlaceholder")}
                      placeholderTextColor={theme.colors.onSurfaceVariant}
                      value={location}
                      onChangeText={setLocation}
                      onFocus={() => setOpenRow(null)}
                      maxLength={200}
                      returnKeyType="done"
                      selectionColor={theme.colors.primary}
                      style={[
                        styles.fieldInput,
                        { color: theme.colors.onSurface },
                      ]}
                    />
                  </View>
                  <ListSeparator inset={LIST_INFO_SEPARATOR_INSET} />
                  <View style={[styles.fieldRow, styles.notesRow]}>
                    <Ionicons
                      name="document-text-outline"
                      size={22}
                      color={theme.colors.onSurfaceVariant}
                      style={styles.notesIcon}
                    />
                    <TextInput
                      accessibilityLabel={t("agenda.event.notes")}
                      placeholder={t("agenda.form.notesPlaceholder")}
                      placeholderTextColor={theme.colors.onSurfaceVariant}
                      value={description}
                      onChangeText={setDescription}
                      onFocus={() => setOpenRow(null)}
                      maxLength={500}
                      multiline
                      selectionColor={theme.colors.primary}
                      style={[
                        styles.fieldInput,
                        styles.notesInput,
                        { color: theme.colors.onSurface },
                      ]}
                    />
                  </View>
                </SquircleView>
              </Animated.View>

              <ListSection
                title={t("agenda.form.when")}
                footer={scheduleError ?? undefined}
                footerIsError={!!scheduleError}
                delay={80}
              >
                <View style={styles.switchRow}>
                  <Ionicons
                    name="sunny-outline"
                    size={22}
                    color={theme.colors.onSurfaceVariant}
                  />
                  <Text
                    style={[styles.rowTitle, { color: theme.colors.onSurface }]}
                  >
                    {t("dates.allDay")}
                  </Text>
                  {/* Interruptor del sistema: en iOS 26 ya es de cristal */}
                  <Switch
                    value={isAllDay}
                    onValueChange={(value) => {
                      Keyboard.dismiss();
                      setIsAllDay(value);
                    }}
                    trackColor={{ true: theme.colors.primary }}
                    accessibilityLabel={t("dates.allDay")}
                  />
                </View>
                <ListSeparator inset={LIST_INFO_SEPARATOR_INSET} />
                <DateTimeRow
                  icon="play-outline"
                  label={t("agenda.form.starts")}
                  mode={isAllDay ? "date" : "datetime"}
                  value={startDate}
                  expanded={openRow === "start"}
                  onToggle={() => toggleRow("start")}
                  onChange={handleStartChange}
                />
                <ListSeparator inset={LIST_INFO_SEPARATOR_INSET} />
                <DateTimeRow
                  icon="stop-outline"
                  label={t("agenda.form.ends")}
                  mode={isAllDay ? "date" : "datetime"}
                  value={endDate}
                  expanded={openRow === "end"}
                  onToggle={() => toggleRow("end")}
                  minimumDate={isAllDay ? toLocalDay(startDate) : startDate}
                  onChange={setEndDate}
                />
              </ListSection>

              <ListSection title={t("agenda.form.color")} delay={120}>
                <View style={styles.colorRow} accessibilityRole="radiogroup">
                  {/* Un `.value` dentro del estilo haría saltar el aviso de Reanimated */}
                  {COLORS.map(({ key, value: optionColor }) => {
                    const selected = color === optionColor;
                    return (
                      <Pressable
                        key={optionColor}
                        onPress={() => {
                          if (selected) return;
                          Haptics.selectionAsync();
                          setColor(optionColor);
                        }}
                        accessibilityRole="radio"
                        accessibilityLabel={t(`colors.${key}`)}
                        accessibilityState={{ checked: selected }}
                        style={styles.colorSlot}
                      >
                        <View
                          style={[
                            styles.colorRing,
                            {
                              borderColor: selected
                                ? optionColor
                                : "transparent",
                            },
                          ]}
                        >
                          <View
                            style={[
                              styles.colorDot,
                              { backgroundColor: optionColor },
                            ]}
                          >
                            {selected && (
                              <Ionicons
                                name="checkmark"
                                size={16}
                                color="#FFFFFF"
                              />
                            )}
                          </View>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </ListSection>

              <ListSection
                footer={
                  isInformative ? t("agenda.form.informativeFooter") : undefined
                }
                delay={160}
              >
                <View style={styles.switchRow}>
                  <Ionicons
                    name="information-circle-outline"
                    size={22}
                    color={theme.colors.onSurfaceVariant}
                  />
                  <Text
                    style={[styles.rowTitle, { color: theme.colors.onSurface }]}
                  >
                    {t("agenda.form.informative")}
                  </Text>
                  <Switch
                    value={isInformative}
                    onValueChange={(value) => {
                      Keyboard.dismiss();
                      setIsInformative(value);
                    }}
                    trackColor={{ true: theme.colors.primary }}
                    accessibilityLabel={t("agenda.form.informative")}
                    accessibilityHint={t("agenda.form.informativeFooter")}
                  />
                </View>
              </ListSection>

              {!isInformative && (
                <ListSection
                  title={t("agenda.form.invited")}
                  footer={inviteFooter}
                  delay={200}
                  action={
                    otherMembers.length > 1 ? (
                      <Pressable
                        onPress={() => {
                          Haptics.selectionAsync();
                          setChosenInvites(allInvited ? new Set() : null);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={
                          allInvited
                            ? t("agenda.form.inviteNone")
                            : t("agenda.form.inviteAll")
                        }
                        hitSlop={12}
                      >
                        <Text
                          style={[
                            styles.sectionAction,
                            { color: theme.colors.primary },
                          ]}
                        >
                          {allInvited
                            ? t("agenda.form.none")
                            : t("agenda.form.all")}
                        </Text>
                      </Pressable>
                    ) : undefined
                  }
                >
                  {otherMembers.length === 0 ? (
                    <View style={styles.switchRow}>
                      <Ionicons
                        name="people-outline"
                        size={22}
                        color={theme.colors.onSurfaceVariant}
                      />
                      <Text
                        style={[
                          styles.emptyText,
                          { color: theme.colors.onSurfaceVariant },
                        ]}
                      >
                        {t("agenda.form.noMoreMembers")}
                      </Text>
                    </View>
                  ) : (
                    otherMembers.map((member, index) => (
                      <React.Fragment key={member.user_id}>
                        {index > 0 && <ListSeparator />}
                        <InviteRow
                          member={member}
                          selected={invited.has(member.user_id)}
                          onPress={handleToggleInvite}
                        />
                      </React.Fragment>
                    ))
                  )}
                </ListSection>
              )}
            </ScrollView>

            {/* El botón se queda pegado encima del teclado; lo de arriba se desplaza si no cabe */}
            <KeyboardFooter>
              <CTAButton
                title={t("agenda.createEvent")}
                loadingText="Creando..."
                iconName="checkmark"
                onPress={handleCreate}
                loading={isCreating}
                disabled={!canCreate}
                backgroundColor={
                  canCreate ? theme.colors.primary : theme.colors.surfaceVariant
                }
                textColor={
                  canCreate
                    ? theme.colors.onPrimary
                    : theme.colors.onSurfaceVariant
                }
              />
            </KeyboardFooter>
          </View>
        </SafeAreaView>
      </BlurTargetView>

      <ConfirmDialog
        visible={!!errorMessage}
        title={t("award.create.failed")}
        message={errorMessage ?? ""}
        type="error"
        confirmText="OK"
        showCancel={false}
        onConfirm={() => setErrorMessage(null)}
        onCancel={() => setErrorMessage(null)}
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
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: 12,
  },
  titleInput: {
    flex: 1,
    fontFamily: "Archivo-SemiBold",
    fontSize: 18,
    paddingRight: 16,
    paddingVertical: 18,
  },
  fieldRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
  },
  fieldInput: {
    flex: 1,
    fontFamily: "Archivo-Regular",
    fontSize: 16,
    paddingVertical: 16,
  },
  notesRow: {
    alignItems: "flex-start",
  },
  notesIcon: {
    marginTop: 14,
  },
  notesInput: {
    lineHeight: 22,
    minHeight: 76,
    paddingTop: 14,
    paddingBottom: 14,
    textAlignVertical: "top",
  },

  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },

  colorRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  colorSlot: {
    width: "25%",
    height: 52,
    justifyContent: "center",
    alignItems: "center",
  },
  colorRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  colorDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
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
  emptyText: {
    flex: 1,
    fontFamily: "Archivo-Regular",
    fontSize: 16,
  },
});
