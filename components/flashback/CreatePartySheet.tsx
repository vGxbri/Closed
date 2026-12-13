/**
 * Hoja para crear un flashback
 * Nombre, horario (empieza, termina y se revela) y tamaño del carrete en bloques agrupados.
 */

import * as Haptics from "expo-haptics";
import React, { useState } from "react";
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { Text, useTheme } from "react-native-paper";
import { useSharedValue } from "react-native-reanimated";

import { BottomSheetModal } from "@/components/ui/BottomSheetModal";
import { CTAButton } from "@/components/ui/CTAButton";
import { DateTimeRow } from "@/components/ui/DateTimeRow";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { flashbackService } from "@/services/flashback.service";
import { t } from "@/lib/i18n";

type FilmSize = "24" | "36";
type ScheduleRow = "start" | "end" | "reveal";

const filmOptions = (): { value: FilmSize; label: string }[] => [
  { value: "24", label: t("flashback.photoCount", { count: 24 }) },
  { value: "36", label: t("flashback.photoCount", { count: 36 }) },
];

const HOUR = 60 * 60 * 1000;

// Horario por defecto: empieza ya, termina en 4 horas y se revela a las 12
const defaultSchedule = () => {
  const now = Date.now();
  return {
    startsAt: new Date(now),
    endsAt: new Date(now + 4 * HOUR),
    revealsAt: new Date(now + 12 * HOUR),
  };
};

export interface CreatePartySheetProps {
  visible: boolean;
  onDismiss: () => void;
  groupId: string;
  onCreated: () => void;
  blurTarget?: React.RefObject<any>;
}

export function CreatePartySheet({
  visible,
  onDismiss,
  groupId,
  onCreated,
  blurTarget,
}: CreatePartySheetProps) {
  const theme = useTheme();
  const { showSnackbar } = useSnackbar();
  const neutralFill = theme.dark
    ? "rgba(255,255,255,0.08)"
    : "rgba(0,0,0,0.05)";

  const [name, setName] = useState("");
  const [schedule, setSchedule] = useState(defaultSchedule);
  const [filmSize, setFilmSize] = useState<FilmSize>("36");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // En iOS solo una rueda de fecha abierta a la vez, como en Calendario
  const [openRow, setOpenRow] = useState<ScheduleRow | null>(null);
  const toggleRow = (row: ScheduleRow) =>
    setOpenRow((prev) => (prev === row ? null : row));

  // Con una rueda abierta la hoja puede no caber: se desplaza, y solo se arrastra para
  // cerrarla desde arriba del todo
  const isScrolledToTop = useSharedValue(true);
  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    isScrolledToTop.set(event.nativeEvent.contentOffset.y <= 0);
  };

  // Cada vez que se abre, empieza de cero con el horario de ahora
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setName("");
      setSchedule(defaultSchedule());
      setFilmSize("36");
      setSubmitError(null);
      setOpenRow(null);
    }
  }

  const { startsAt, endsAt, revealsAt } = schedule;

  const scheduleError =
    endsAt <= startsAt
      ? t("agenda.form.endBeforeStart")
      : revealsAt <= endsAt
        ? t("flashback.form.revealAfterEnd")
        : null;
  const canSubmit = !!name.trim() && !scheduleError;

  const handleCreate = async () => {
    if (!canSubmit || isSubmitting) return;

    try {
      setIsSubmitting(true);
      setSubmitError(null);
      await flashbackService.createParty({
        group_id: groupId,
        name: name.trim(),
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        reveals_at: revealsAt.toISOString(),
        photo_limit: Number(filmSize),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showSnackbar(t("flashback.form.created"), "success");
      onDismiss();
      onCreated();
    } catch {
      setSubmitError(t("flashback.form.createFailed"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const footer = submitError ?? scheduleError;

  return (
    <BottomSheetModal
      visible={visible}
      onDismiss={onDismiss}
      blurTarget={blurTarget}
      contentStyle={styles.content}
      isScrolledToTop={isScrolledToTop}
      // Girar la rueda hacia abajo arrastraría la hoja
      dragEnabled={openRow === null}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: theme.colors.onSurface }]}
        >
          {t("flashback.new")}
        </Text>
        <Text
          style={[styles.subtitle, { color: theme.colors.onSurfaceVariant }]}
        >
          {t("flashback.form.subtitle")}
        </Text>

        <View style={[styles.group, { backgroundColor: neutralFill }]}>
          <TextInput
            accessibilityLabel={t("flashback.form.nameLabel")}
            value={name}
            onChangeText={setName}
            placeholder={t("flashback.form.namePlaceholder")}
            placeholderTextColor={theme.colors.onSurfaceVariant}
            selectionColor={theme.colors.primary}
            maxLength={60}
            returnKeyType="done"
            style={[styles.input, { color: theme.colors.onSurface }]}
          />
        </View>

        <View style={[styles.group, { backgroundColor: neutralFill }]}>
          <DateTimeRow
            icon="play-outline"
            label={t("agenda.form.starts")}
            value={startsAt}
            expanded={openRow === "start"}
            onToggle={() => toggleRow("start")}
            onChange={(date) =>
              setSchedule((prev) => ({ ...prev, startsAt: date }))
            }
          />
          <View
            style={[
              styles.separator,
              { backgroundColor: theme.colors.outlineVariant },
            ]}
          />
          <DateTimeRow
            icon="stop-outline"
            label={t("agenda.form.ends")}
            value={endsAt}
            expanded={openRow === "end"}
            onToggle={() => toggleRow("end")}
            minimumDate={startsAt}
            onChange={(date) =>
              setSchedule((prev) => ({ ...prev, endsAt: date }))
            }
          />
          <View
            style={[
              styles.separator,
              { backgroundColor: theme.colors.outlineVariant },
            ]}
          />
          <DateTimeRow
            icon="eye-outline"
            label={t("flashback.reveals")}
            value={revealsAt}
            expanded={openRow === "reveal"}
            onToggle={() => toggleRow("reveal")}
            minimumDate={endsAt}
            onChange={(date) =>
              setSchedule((prev) => ({ ...prev, revealsAt: date }))
            }
          />
        </View>
        {footer && (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.footer, { color: theme.colors.error }]}
          >
            {footer}
          </Text>
        )}

        <Text
          accessibilityRole="header"
          style={[styles.label, { color: theme.colors.onSurfaceVariant }]}
        >
          {t("flashback.roll")}
        </Text>
        <SegmentedControl
          options={filmOptions()}
          value={filmSize}
          onChange={setFilmSize}
        />
      </ScrollView>

      <View style={styles.actions}>
        <CTAButton
          title={t("flashback.create")}
          loadingText="Creando..."
          iconName="camera"
          onPress={handleCreate}
          loading={isSubmitting}
          disabled={!canSubmit}
          backgroundColor={
            canSubmit ? theme.colors.primary : theme.colors.surfaceVariant
          }
          textColor={
            canSubmit ? theme.colors.onPrimary : theme.colors.onSurfaceVariant
          }
        />
      </View>
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
    paddingBottom: 34,
  },
  title: {
    fontFamily: "Archivo-Bold",
    fontSize: 20,
    lineHeight: 25,
    paddingHorizontal: 6,
    paddingTop: 4,
  },
  subtitle: {
    fontFamily: "Archivo-Regular",
    fontSize: 14,
    lineHeight: 19,
    paddingHorizontal: 6,
    marginTop: 4,
  },
  group: {
    borderRadius: 22,
    overflow: "hidden",
    marginTop: 14,
  },
  input: {
    fontFamily: "Archivo-Regular",
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  // Empieza después del icono de la fila de fecha
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16 + 22 + 14,
  },
  footer: {
    fontFamily: "Archivo-Regular",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 8,
    marginHorizontal: 6,
  },
  label: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 14,
    marginTop: 20,
    marginBottom: 8,
    marginHorizontal: 6,
  },
  actions: {
    marginTop: 20,
  },
});
