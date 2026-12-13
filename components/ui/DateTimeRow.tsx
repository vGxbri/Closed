/**
 * Fila de fecha y hora
 * Fila de lista agrupada con una etiqueta y la fecha elegida. En iOS, al tocarla se despliega
 * debajo la rueda de fecha y hora, como en Calendario; en Android, la fecha y luego la hora
 * en los diálogos nativos. Con `mode="date"` solo se elige el día.
 */

import { Ionicons } from "@expo/vector-icons";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import React, { useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeIn } from "react-native-reanimated";
import { formatDate } from "@/lib/format";
import { getFormatLocale, t } from "@/lib/i18n";

interface DateTimeRowProps {
  icon?: keyof typeof Ionicons.glyphMap;
  label: string;
  value: Date;
  onChange: (date: Date) => void;
  minimumDate?: Date;
  /** Solo el día, sin hora: para eventos de todo el día. */
  mode?: "datetime" | "date";
  /** Solo iOS: para que la lista deje abierta una sola rueda a la vez. Sin ellos, la fila decide. */
  expanded?: boolean;
  onToggle?: () => void;
}

const formatDateTime = (date: Date) =>
  formatDate(date, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

const formatDay = (date: Date) =>
  formatDate(date, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

// Android no tiene selector de fecha y hora a la vez: primero el día, después la hora
function openAndroidPicker(
  value: Date,
  onChange: (date: Date) => void,
  minimumDate?: Date,
  dateOnly = false,
) {
  DateTimePickerAndroid.open({
    value,
    mode: "date",
    minimumDate,
    onChange: (event, day) => {
      if (event.type === "dismissed" || !day) return;
      if (dateOnly) {
        // Conserva la hora que tuviera: solo cambia el día
        onChange(
          new Date(
            day.getFullYear(),
            day.getMonth(),
            day.getDate(),
            value.getHours(),
            value.getMinutes(),
          ),
        );
        return;
      }
      DateTimePickerAndroid.open({
        value,
        mode: "time",
        is24Hour: true,
        onChange: (timeEvent, time) => {
          if (timeEvent.type === "dismissed" || !time) return;
          onChange(
            new Date(
              day.getFullYear(),
              day.getMonth(),
              day.getDate(),
              time.getHours(),
              time.getMinutes(),
            ),
          );
        },
      });
    },
  });
}

export function DateTimeRow({
  icon,
  label,
  value,
  onChange,
  minimumDate,
  mode = "datetime",
  expanded,
  onToggle,
}: DateTimeRowProps) {
  const theme = useTheme();
  const dateOnly = mode === "date";
  const formatted = dateOnly ? formatDay(value) : formatDateTime(value);
  const [localExpanded, setLocalExpanded] = useState(false);
  const isExpanded = expanded ?? localExpanded;
  const neutralFill = theme.dark
    ? "rgba(255,255,255,0.08)"
    : "rgba(0,0,0,0.05)";

  const labelBlock = (
    <>
      {icon && (
        <Ionicons name={icon} size={22} color={theme.colors.onSurfaceVariant} />
      )}
      <Text style={[styles.label, { color: theme.colors.onSurface }]}>
        {label}
      </Text>
    </>
  );

  if (Platform.OS === "ios") {
    // El selector compacto de iOS abre su calendario en una ventana emergente que queda
    // debajo de las hojas (van en su propia ventana): por eso la rueda va dentro de la fila
    const toggle = () =>
      onToggle ? onToggle() : setLocalExpanded((prev) => !prev);

    return (
      <View>
        <Pressable
          onPress={toggle}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${formatted}`}
          accessibilityHint={
            isExpanded
              ? dateOnly
                ? t("dateTime.hideDate")
                : t("dateTime.hideDateTime")
              : dateOnly
                ? t("dateTime.showDate")
                : t("dateTime.showDateTime")
          }
          accessibilityState={{ expanded: isExpanded }}
          style={({ pressed }) => [styles.row, { opacity: pressed ? 0.55 : 1 }]}
        >
          {labelBlock}
          <View
            style={[
              styles.chip,
              {
                backgroundColor: isExpanded
                  ? `${theme.colors.primary}1F`
                  : neutralFill,
              },
            ]}
          >
            <Text
              style={[
                styles.value,
                {
                  color: isExpanded
                    ? theme.colors.primary
                    : theme.colors.onSurface,
                },
              ]}
            >
              {formatted}
            </Text>
          </View>
        </Pressable>
        {isExpanded && (
          <Animated.View entering={FadeIn.duration(200)} style={styles.wheel}>
            <DateTimePicker
              value={value}
              mode={mode}
              display="spinner"
              onChange={(_, date) => {
                if (date) onChange(date);
              }}
              minimumDate={minimumDate}
              locale={getFormatLocale()}
              textColor={theme.colors.onSurface}
              themeVariant={theme.dark ? "dark" : "light"}
              accessibilityLabel={label}
            />
          </Animated.View>
        )}
      </View>
    );
  }

  return (
    <Pressable
      onPress={() => openAndroidPicker(value, onChange, minimumDate, dateOnly)}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${formatted}`}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.55 : 1 }]}
    >
      {labelBlock}
      <Text style={[styles.value, { color: theme.colors.primary }]}>
        {formatted}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  label: {
    flex: 1,
    fontFamily: "Archivo-SemiBold",
    fontSize: 16,
  },
  value: {
    fontFamily: "Archivo-Medium",
    fontSize: 15,
  },
  // Cápsula como la del selector compacto de iOS
  chip: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  wheel: {
    alignItems: "center",
    paddingBottom: 8,
  },
});
