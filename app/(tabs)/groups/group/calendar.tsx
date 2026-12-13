/**
 * Widget Agenda del grupo
 * Calendario del mes con los eventos marcados y, debajo, los eventos y las fotos del día
 * elegido en bloques agrupados.
 */
import { Ionicons } from "@expo/vector-icons";
import { BlurTargetView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useFocusEffect } from "expo-router/react-navigation";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  EventRow,
  formatDayForReader,
  formatDayTitle,
} from "@/components/agenda/AgendaRows";
import { CircleButton } from "@/components/ui/CircleButton";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import {
  LIST_INFO_SEPARATOR_INSET,
  ListSection,
  ListSeparator,
  ListSkeleton,
} from "@/components/ui/ListSection";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { StepTitle } from "@/components/ui/StepTitle";
import { useWidgetTone } from "@/components/widgets/visuals";
import { useGroup } from "@/hooks";
import { useRefreshOnFocus } from "@/hooks/useRefreshOnFocus";
import {
  buildCalendarMonthLayout,
  CALENDAR_EVENT_MARKER_GAP,
  CALENDAR_EVENT_MARKER_SIZE,
  CalendarWeekBar,
  getMondayBasedOffset,
} from "@/lib/calendarMonthLayout";
import { formatMonthName, weekdayInitials } from "@/lib/format";
import { isCached, readCache, writeCache } from "@/lib/queryCache";
import { realtimeChannel } from "@/lib/realtime";
import { eventsService } from "@/services/events.service";
import {
  CalendarEventWithDetails,
  GalleryImageWithUser,
} from "@/types/database";
import { t } from "@/lib/i18n";

const MARKER_STEP = CALENDAR_EVENT_MARKER_SIZE + CALENDAR_EVENT_MARKER_GAP;
const BASE_ROW_HEIGHT = 46;
const DAY_SIZE = 34;

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

const WeekEventBar = React.memo<{ bar: CalendarWeekBar }>(({ bar }) => {
  const leftFrac = bar.roundLeft ? (bar.startCol + 0.5) / 7 : bar.startCol / 7;
  const rightFrac = bar.roundRight
    ? (bar.endCol + 0.5) / 7
    : (bar.endCol + 1) / 7;
  const widthFrac = Math.max(0, rightFrac - leftFrac);
  const bottom = 2 + bar.lane * MARKER_STEP;
  const radius = CALENDAR_EVENT_MARKER_SIZE / 2;

  return (
    <View
      style={{
        position: "absolute",
        left: `${leftFrac * 100}%`,
        width: `${widthFrac * 100}%`,
        bottom,
        height: CALENDAR_EVENT_MARKER_SIZE,
        backgroundColor: bar.color,
        borderTopLeftRadius: bar.roundLeft ? radius : 0,
        borderBottomLeftRadius: bar.roundLeft ? radius : 0,
        borderTopRightRadius: bar.roundRight ? radius : 0,
        borderBottomRightRadius: bar.roundRight ? radius : 0,
      }}
    />
  );
});
WeekEventBar.displayName = "WeekEventBar";

interface CalendarGridProps {
  year: number;
  month: number;
  selectedDate: Date;
  singleDayDots: Map<number, string[]>;
  weekBarsByRow: Map<number, CalendarWeekBar[]>;
  maxLanesByRow: Map<number, number>;
  onSelectDate: (date: Date) => void;
  todayDate: Date;
}

const CalendarGrid = React.memo<CalendarGridProps>(
  ({
    year,
    month,
    selectedDate,
    singleDayDots,
    weekBarsByRow,
    maxLanesByRow,
    onSelectDate,
    todayDate,
  }) => {
    const theme = useTheme();

    const cells = useMemo(() => {
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      const startOffset = getMondayBasedOffset(year, month);
      const result: (number | null)[] = [];
      for (let i = 0; i < startOffset; i++) result.push(null);
      for (let d = 1; d <= daysInMonth; d++) result.push(d);
      return result;
    }, [year, month]);

    return (
      <View>
        <View
          style={styles.dayHeaderRow}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {weekdayInitials().map((d, index) => (
            <Text
              key={index}
              style={[
                styles.dayHeaderText,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {d}
            </Text>
          ))}
        </View>

        {Array.from({ length: Math.ceil(cells.length / 7) }).map(
          (_, rowIdx) => {
            const rowCells = cells.slice(rowIdx * 7, rowIdx * 7 + 7);
            while (rowCells.length < 7) rowCells.push(null);

            const rowBars = weekBarsByRow.get(rowIdx) || [];
            const laneCount = maxLanesByRow.get(rowIdx) || 0;
            const rowHasDots = rowCells.some(
              (d) => d !== null && (singleDayDots.get(d) || []).length > 0,
            );
            const markerRows = laneCount + (rowHasDots ? 1 : 0);
            const extraHeight = Math.max(0, markerRows - 1) * MARKER_STEP;
            const rowHeight = BASE_ROW_HEIGHT + extraHeight;
            const dotBottom = 2 + laneCount * MARKER_STEP;

            return (
              <View key={rowIdx} style={[styles.dayRow, { height: rowHeight }]}>
                {rowCells.map((day, colIdx) => {
                  if (day === null) {
                    return <View key={`e-${colIdx}`} style={styles.dayCell} />;
                  }

                  const date = new Date(year, month, day);
                  const selected = sameDay(date, selectedDate);
                  const today = sameDay(date, todayDate);
                  const colors = singleDayDots.get(day) || [];
                  const hasEvents =
                    colors.length > 0 ||
                    rowBars.some(
                      (bar) => colIdx >= bar.startCol && colIdx <= bar.endCol,
                    );

                  return (
                    <Pressable
                      key={day}
                      style={styles.dayCell}
                      onPress={() => onSelectDate(date)}
                      accessibilityRole="button"
                      accessibilityLabel={`${today ? `${t("dates.today")}, ` : ""}${formatDayForReader(date)}${
                        hasEvents ? `, ${t("agenda.withEvents")}` : ""
                      }`}
                      accessibilityState={{ selected }}
                    >
                      <View
                        style={[
                          styles.dayCircle,
                          selected && {
                            backgroundColor: theme.colors.primary,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.dayText,
                            (today || selected) && styles.dayTextStrong,
                            {
                              color: selected
                                ? theme.colors.onPrimary
                                : today
                                  ? theme.colors.primary
                                  : theme.colors.onSurface,
                            },
                          ]}
                        >
                          {day}
                        </Text>
                      </View>

                      {colors.length > 0 && (
                        <View style={[styles.dotRow, { bottom: dotBottom }]}>
                          {colors.slice(0, 3).map((c, i) => (
                            <View
                              key={i}
                              style={[styles.eventDot, { backgroundColor: c }]}
                            />
                          ))}
                        </View>
                      )}
                    </Pressable>
                  );
                })}

                {rowBars.length > 0 && (
                  <View style={StyleSheet.absoluteFill} pointerEvents="none">
                    {rowBars.map((bar) => (
                      <WeekEventBar
                        key={`${bar.eventId}-${bar.lane}-${bar.startCol}`}
                        bar={bar}
                      />
                    ))}
                  </View>
                )}
              </View>
            );
          },
        )}
      </View>
    );
  },
);

CalendarGrid.displayName = "CalendarGrid";

interface MonthButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}

// Flecha para cambiar de mes: círculo neutro dentro de la tarjeta, con área táctil de 44
function MonthButton({ icon, label, onPress }: MonthButtonProps) {
  const theme = useTheme();
  const neutralFill = theme.dark
    ? "rgba(255,255,255,0.08)"
    : "rgba(0,0,0,0.05)";

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [
        styles.monthButton,
        { backgroundColor: neutralFill, opacity: pressed ? 0.55 : 1 },
      ]}
    >
      <Ionicons name={icon} size={20} color={theme.colors.onSurface} />
    </Pressable>
  );
}

interface DayPhotosProps {
  photos: GalleryImageWithUser[];
}

// Fotos subidas a la galería el día elegido, en una tira horizontal
const DayPhotos = React.memo<DayPhotosProps>(({ photos }) => {
  if (photos.length === 0) return null;

  return (
    <ListSection
      title={t("agenda.dayPhotos")}
      aside={String(photos.length)}
      delay={120}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.photosScroll}
        accessibilityLabel={t("home.archivo.photos", { count: photos.length })}
      >
        {photos.map((photo) => (
          <SquircleView
            key={photo.id}
            style={styles.photoThumb}
            cornerSmoothing={1}
          >
            <Image
              source={{ uri: photo.thumbnail_url || photo.media_url }}
              style={styles.photoThumbImage}
              contentFit="cover"
              transition={200}
              accessible={false}
            />
          </SquircleView>
        ))}
      </ScrollView>
    </ListSection>
  );
});

DayPhotos.displayName = "DayPhotos";

// Esqueleto de carga: hueco del calendario y un bloque con filas vacías
function CalendarSkeleton() {
  const theme = useTheme();
  const fill = theme.dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)";

  return (
    <View>
      <SquircleView
        style={[styles.skeletonGrid, { backgroundColor: fill }]}
        cornerSmoothing={1}
      />
      <ListSkeleton rows={2} />
    </View>
  );
}

export default function CalendarScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const coral = useWidgetTone("coral");
  const { showSnackbar } = useSnackbar();
  const { group, isAdmin } = useGroup(id);

  const canCreateEvents =
    isAdmin || (group?.settings?.allow_member_create_events ?? true);

  const today = useMemo(() => new Date(), []);
  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState(today);
  // El mes en curso se guarda para pintar la agenda al momento al volver a ella
  const [events, setEvents] = useState<CalendarEventWithDetails[]>(
    () =>
      readCache(`calendar:${id}:${today.getFullYear()}-${today.getMonth()}`) ??
      [],
  );
  const [dayEvents, setDayEvents] = useState<CalendarEventWithDetails[]>([]);
  const [dayPhotos, setDayPhotos] = useState<GalleryImageWithUser[]>([]);
  const [isLoading, setIsLoading] = useState(
    () =>
      !isCached(`calendar:${id}:${today.getFullYear()}-${today.getMonth()}`),
  );
  const [isLoadingDayEvents, setIsLoadingDayEvents] = useState(false);

  // El esqueleto del mes solo sale en la primera carga, sin nada guardado
  const fetchMonthEvents = useCallback(async () => {
    if (!id) return;
    try {
      const data = await eventsService.getGroupEvents(
        id,
        currentYear,
        currentMonth,
      );
      setEvents(data);
      writeCache(`calendar:${id}:${currentYear}-${currentMonth}`, data);
    } catch {
      showSnackbar(t("agenda.loadFailed"), "error");
    } finally {
      setIsLoading(false);
    }
  }, [id, currentYear, currentMonth, showSnackbar]);

  useEffect(() => {
    fetchMonthEvents();
  }, [fetchMonthEvents]);

  // Al volver a la pantalla o con cambios en tiempo real se refresca en silencio,
  // sin esqueleto ni vaciar lo que ya se ve
  const fetchDayEvents = useCallback(
    async (silent = false) => {
      if (!id) return;
      try {
        if (!silent) setIsLoadingDayEvents(true);
        const data = await eventsService.getEventsForDate(id, selectedDate);
        setDayEvents(data);
      } catch {
        showSnackbar(t("agenda.dayLoadFailed"), "error");
      } finally {
        setIsLoadingDayEvents(false);
      }
    },
    [id, selectedDate, showSnackbar],
  );

  useEffect(() => {
    fetchDayEvents();
  }, [fetchDayEvents]);

  const fetchDayPhotos = useCallback(
    async (silent = false) => {
      if (!id) return;
      try {
        if (!silent) setDayPhotos([]);
        const photos = await eventsService.getGalleryImagesForDate(
          id,
          selectedDate,
        );
        setDayPhotos(photos);
      } catch {}
    },
    [id, selectedDate],
  );

  useEffect(() => {
    fetchDayPhotos();
  }, [fetchDayPhotos]);

  useRefreshOnFocus(() => {
    fetchMonthEvents();
    fetchDayEvents(true);
    fetchDayPhotos(true);
  });

  // El canal se mantiene aunque cambien el mes o el día: avisa a la versión
  // más reciente de las cargas
  const onEventsChangedRef = useRef(() => {});
  useLayoutEffect(() => {
    onEventsChangedRef.current = () => {
      fetchMonthEvents();
      fetchDayEvents(true);
    };
  });

  useFocusEffect(
    useCallback(() => {
      const subscription = realtimeChannel(`calendar-events-realtime:${id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "events",
            filter: `group_id=eq.${id}`,
          },
          () => onEventsChangedRef.current(),
        )
        .subscribe();

      return () => {
        subscription.unsubscribe();
      };
    }, [id]),
  );

  const handleSelectDate = useCallback((date: Date) => {
    Haptics.selectionAsync();
    setDayEvents([]);
    setSelectedDate(date);
  }, []);

  const calendarLayout = useMemo(
    () => buildCalendarMonthLayout(events, currentYear, currentMonth),
    [events, currentYear, currentMonth],
  );

  // Cambia de mes y se queda en el mismo número de día, o el último si no existe
  const goToMonth = useCallback(
    (delta: number) => {
      setEvents([]);
      setDayEvents([]);
      const target = new Date(currentYear, currentMonth + delta, 1);
      const newYear = target.getFullYear();
      const newMonth = target.getMonth();
      setCurrentMonth(newMonth);
      setCurrentYear(newYear);

      const daysInNewMonth = new Date(newYear, newMonth + 1, 0).getDate();
      const targetDay = Math.min(selectedDate.getDate(), daysInNewMonth);
      setSelectedDate(new Date(newYear, newMonth, targetDay));
    },
    [currentMonth, currentYear, selectedDate],
  );

  const goToToday = useCallback(() => {
    Haptics.selectionAsync();
    const isDifferent =
      currentYear !== today.getFullYear() || currentMonth !== today.getMonth();
    if (isDifferent) {
      setEvents([]);
      setDayEvents([]);
      setCurrentYear(today.getFullYear());
      setCurrentMonth(today.getMonth());
    }
    setSelectedDate(today);
  }, [today, currentYear, currentMonth]);

  const handleCreateEvent = useCallback(() => {
    if (!canCreateEvents) {
      showSnackbar(t("agenda.onlyAdmins"), "info");
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({
      pathname: "/groups/group/createEvent",
      params: { id, date: selectedDate.toISOString() },
    } as never);
  }, [router, id, selectedDate, canCreateEvents, showSnackbar]);

  const handleEventPress = useCallback(
    (event: CalendarEventWithDetails) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      router.push({
        pathname: "/groups/group/eventDetail",
        params: { id, eventId: event.id },
      } as never);
    },
    [router, id],
  );

  const isOnToday = sameDay(selectedDate, today);
  const dayTitle = formatDayTitle(selectedDate);

  const renderDayEvents = () => {
    if (isLoadingDayEvents && dayEvents.length === 0) {
      return <ListSkeleton rows={1} />;
    }

    return (
      <ListSection
        title={dayTitle}
        aside={
          dayEvents.length > 0
            ? t("agenda.eventCount", { count: dayEvents.length })
            : undefined
        }
        delay={80}
      >
        {dayEvents.length > 0 ? (
          dayEvents.map((event, index) => (
            <React.Fragment key={event.id}>
              {index > 0 && <ListSeparator />}
              <EventRow event={event} onPress={handleEventPress} />
            </React.Fragment>
          ))
        ) : (
          <>
            <View style={styles.emptyRow}>
              <Ionicons
                name="calendar-clear-outline"
                size={22}
                color={theme.colors.onSurfaceVariant}
              />
              <Text
                style={[
                  styles.emptyText,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {t("agenda.noEventsDay")}
              </Text>
            </View>
            {canCreateEvents && (
              <>
                <ListSeparator inset={LIST_INFO_SEPARATOR_INSET} />
                <Pressable
                  onPress={handleCreateEvent}
                  accessibilityRole="button"
                  accessibilityLabel={t("agenda.addEventOn", {
                    date: formatDayForReader(selectedDate),
                  })}
                  style={({ pressed }) => [
                    styles.emptyRow,
                    { opacity: pressed ? 0.55 : 1 },
                  ]}
                >
                  <Ionicons
                    name="add-circle"
                    size={22}
                    color={theme.colors.primary}
                  />
                  <Text
                    style={[styles.addText, { color: theme.colors.primary }]}
                  >
                    {t("agenda.addEvent")}
                  </Text>
                </Pressable>
              </>
            )}
          </>
        )}
      </ListSection>
    );
  };

  return (
    <BlurTargetView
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
          <StepTitle
            main={t("agenda.titleMain")}
            accent={t("agenda.titleAccent")}
          />
        </View>

        {isLoading ? (
          <CalendarSkeleton />
        ) : (
          <>
            <Animated.View entering={FadeInDown.duration(400)}>
              <SquircleView
                style={[
                  styles.calendarCard,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.outlineVariant,
                  },
                ]}
                cornerSmoothing={1}
              >
                <View style={styles.monthHeader}>
                  <Text
                    accessibilityRole="header"
                    accessibilityLiveRegion="polite"
                    style={[
                      styles.monthLabel,
                      { color: theme.colors.onSurface },
                    ]}
                  >
                    {formatMonthName(currentMonth)}{" "}
                    <Text style={{ color: coral.text }}>{currentYear}</Text>
                  </Text>
                  {!isOnToday && (
                    <Pressable
                      onPress={goToToday}
                      accessibilityRole="button"
                      accessibilityLabel={t("agenda.goToToday")}
                      hitSlop={8}
                      style={({ pressed }) => [
                        styles.todayButton,
                        {
                          backgroundColor: `${theme.colors.primary}1F`,
                          opacity: pressed ? 0.55 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.todayText,
                          { color: theme.colors.primary },
                        ]}
                      >
                        {t("dates.today")}
                      </Text>
                    </Pressable>
                  )}
                  <MonthButton
                    icon="chevron-back"
                    label={t("agenda.previousMonth")}
                    onPress={() => goToMonth(-1)}
                  />
                  <MonthButton
                    icon="chevron-forward"
                    label={t("agenda.nextMonth")}
                    onPress={() => goToMonth(1)}
                  />
                </View>

                <CalendarGrid
                  year={currentYear}
                  month={currentMonth}
                  selectedDate={selectedDate}
                  singleDayDots={calendarLayout.singleDayDots}
                  weekBarsByRow={calendarLayout.weekBarsByRow}
                  maxLanesByRow={calendarLayout.maxLanesByRow}
                  onSelectDate={handleSelectDate}
                  todayDate={today}
                />
              </SquircleView>
            </Animated.View>

            {renderDayEvents()}

            <DayPhotos photos={dayPhotos} />
          </>
        )}
      </ScrollView>

      <FloatingTopBar
        onBack={() => router.back()}
        right={
          canCreateEvents ? (
            <CircleButton
              icon="add"
              label={t("agenda.createEvent")}
              onPress={handleCreateEvent}
            />
          ) : undefined
        }
      />
    </BlurTargetView>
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

  calendarCard: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    paddingHorizontal: 12,
    paddingTop: 14,
    paddingBottom: 10,
  },
  monthHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 6,
    marginBottom: 12,
  },
  monthLabel: {
    flex: 1,
    fontFamily: "Archivo-Bold",
    fontSize: 20,
  },
  todayButton: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    justifyContent: "center",
  },
  todayText: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 15,
  },
  monthButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
  },

  dayHeaderRow: {
    flexDirection: "row",
    marginBottom: 4,
  },
  dayHeaderText: {
    flex: 1,
    textAlign: "center",
    fontFamily: "Archivo-SemiBold",
    fontSize: 12,
    letterSpacing: 0.5,
    paddingVertical: 4,
  },
  dayRow: {
    flexDirection: "row",
    marginBottom: 2,
  },
  dayCell: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 2,
  },
  dayCircle: {
    width: DAY_SIZE,
    height: DAY_SIZE,
    borderRadius: DAY_SIZE / 2,
    justifyContent: "center",
    alignItems: "center",
  },
  dayText: {
    fontFamily: "Archivo-Medium",
    fontSize: 16,
    fontVariant: ["tabular-nums"],
  },
  dayTextStrong: {
    fontFamily: "Archivo-Bold",
  },
  dotRow: {
    flexDirection: "row",
    gap: 2,
    position: "absolute",
    alignSelf: "center",
  },
  eventDot: {
    width: CALENDAR_EVENT_MARKER_SIZE,
    height: CALENDAR_EVENT_MARKER_SIZE,
    borderRadius: CALENDAR_EVENT_MARKER_SIZE / 2,
  },

  emptyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  emptyText: {
    flex: 1,
    fontFamily: "Archivo-Regular",
    fontSize: 16,
  },
  addText: {
    flex: 1,
    fontFamily: "Archivo-SemiBold",
    fontSize: 16,
  },

  photosScroll: {
    gap: 8,
    padding: 12,
  },
  photoThumb: {
    width: 76,
    height: 76,
    borderRadius: 14,
    overflow: "hidden",
  },
  photoThumbImage: {
    width: 76,
    height: 76,
  },

  skeletonGrid: {
    height: 320,
    borderRadius: 24,
  },
});
