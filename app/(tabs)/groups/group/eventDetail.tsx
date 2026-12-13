/**
 * Detalle de evento
 * Tarjeta con el título y el color del evento, cuándo y dónde, notas, la respuesta propia
 * y los participantes en bloques agrupados. Quien lo creó o un administrador puede borrarlo.
 */
import { Ionicons } from "@expo/vector-icons";
import { BlurTargetView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  AgendaInfoRow,
  ParticipantRow,
  RSVP_CHOICES,
  sortParticipants,
  useRsvpStyles,
} from "@/components/agenda/AgendaRows";
import { CircleButton } from "@/components/ui/CircleButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CTAButton } from "@/components/ui/CTAButton";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import {
  LIST_INFO_SEPARATOR_INSET,
  ListSection,
  ListSeparator,
  ListSkeleton,
} from "@/components/ui/ListSection";
import { MenuOption, OptionsMenu } from "@/components/ui/OptionsMenu";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { StatusView } from "@/components/ui/StatusView";
import { WidgetWatermark } from "@/components/widgets/visuals";
import { useAuth, useGroup } from "@/hooks";
import { getEventScheduleDisplay } from "@/lib/eventSchedule";
import { eventsService } from "@/services/events.service";
import { CalendarEventWithDetails, RsvpStatus } from "@/types/database";
import { t } from "@/lib/i18n";

// Esqueleto de carga: hueco de la tarjeta y dos bloques
function EventDetailSkeleton() {
  const theme = useTheme();
  const fill = theme.dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)";

  return (
    <View>
      <SquircleView
        style={[styles.skeletonSummary, { backgroundColor: fill }]}
        cornerSmoothing={1}
      />
      <ListSkeleton rows={2} />
      <ListSkeleton rows={3} />
    </View>
  );
}

export default function EventDetailScreen() {
  const { id, eventId } = useLocalSearchParams<{
    id: string;
    eventId: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const rsvpStyles = useRsvpStyles();
  const { showSnackbar } = useSnackbar();
  const { user } = useAuth();
  const { isAdmin } = useGroup(id);
  const backgroundRef = React.useRef(null);

  const [event, setEvent] = useState<CalendarEventWithDetails | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingRsvp, setUpdatingRsvp] = useState<RsvpStatus | null>(null);
  const [menuVisible, setMenuVisible] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadEvent = useCallback(async () => {
    if (!eventId) return;
    try {
      setIsLoading(true);
      const data = await eventsService.getEvent(eventId);
      setEvent(data);
    } catch {
      showSnackbar(t("agenda.event.loadFailed"), "error");
    } finally {
      setIsLoading(false);
    }
  }, [eventId, showSnackbar]);

  useEffect(() => {
    loadEvent();
  }, [loadEvent]);

  const myRsvp = useMemo<RsvpStatus | null>(() => {
    if (!event || !user) return null;
    return (
      event.participants.find((p) => p.user_id === user.id)?.status ?? null
    );
  }, [event, user]);

  const handleRsvp = useCallback(
    async (status: RsvpStatus) => {
      if (!eventId || updatingRsvp || status === myRsvp) return;
      Haptics.selectionAsync();
      try {
        setUpdatingRsvp(status);
        await eventsService.updateRsvp(eventId, status);
        setEvent(await eventsService.getEvent(eventId));
      } catch {
        showSnackbar(t("agenda.event.rsvpFailed"), "error");
      } finally {
        setUpdatingRsvp(null);
      }
    },
    [eventId, updatingRsvp, myRsvp, showSnackbar],
  );

  const handleDeleteConfirm = useCallback(async () => {
    setConfirmDelete(false);
    try {
      await eventsService.deleteEvent(eventId);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showSnackbar(t("agenda.event.deleted"), "success");
      router.back();
    } catch {
      showSnackbar(t("agenda.event.deleteFailed"), "error");
    }
  }, [eventId, showSnackbar, router]);

  const canManage = !!event && (event.created_by === user?.id || isAdmin);

  const schedule = useMemo(
    () => (event ? getEventScheduleDisplay(event) : null),
    [event],
  );
  const participants = useMemo(
    () => (event ? sortParticipants(event.participants) : []),
    [event],
  );
  const goingCount = participants.filter((p) => p.status === "accepted").length;

  const menuOptions: MenuOption[] = [
    {
      label: t("agenda.event.delete"),
      icon: "trash-outline",
      isDestructive: true,
      action: () => setConfirmDelete(true),
    },
  ];

  if (!isLoading && !event) {
    return (
      <StatusView
        icon="calendar-clear-outline"
        color={theme.colors.onSurfaceVariant}
        title={t("agenda.event.notFound")}
        message={t("agenda.event.maybeDeleted")}
        onClose={() => router.back()}
      >
        <CTAButton
          title={t("common.goBack")}
          iconName="arrow-back"
          onPress={() => router.back()}
        />
      </StatusView>
    );
  }

  const renderContent = () => {
    if (!event || !schedule) return <EventDetailSkeleton />;

    const creator = event.creator?.display_name;

    return (
      <>
        {/* Tarjeta del evento: su color como acento y su icono de fondo */}
        <Animated.View entering={FadeInDown.duration(400)}>
          <SquircleView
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
              icon="calendar"
              color={event.color}
              size={132}
              wide
            />
            <View style={styles.summaryLabelRow}>
              <View
                style={[styles.colorDot, { backgroundColor: event.color }]}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              />
              <Text
                style={[
                  styles.summaryLabel,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {t("agenda.event.label")}
              </Text>
            </View>
            <Text
              accessibilityRole="header"
              style={[styles.summaryTitle, { color: theme.colors.onSurface }]}
            >
              {event.title}
            </Text>
            {creator && (
              <Text
                style={[
                  styles.summaryDetail,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {t("agenda.event.createdBy", { name: creator })}
              </Text>
            )}
          </SquircleView>
        </Animated.View>

        <ListSection title={t("agenda.event.whenWhere")} delay={60}>
          <AgendaInfoRow
            icon={schedule.isMultiDay ? "calendar" : "calendar-outline"}
            label={t("agenda.event.date")}
            text={schedule.dateLabel}
          />
          <ListSeparator inset={LIST_INFO_SEPARATOR_INSET} />
          <AgendaInfoRow
            icon={event.is_all_day ? "sunny-outline" : "time-outline"}
            label={t("agenda.event.time")}
            text={schedule.timeLabel}
          />
          {event.location ? (
            <>
              <ListSeparator inset={LIST_INFO_SEPARATOR_INSET} />
              <AgendaInfoRow
                icon="location-outline"
                label={t("agenda.event.place")}
                text={event.location}
              />
            </>
          ) : null}
        </ListSection>

        {event.description ? (
          <ListSection title={t("agenda.event.notes")} delay={100}>
            <Text
              selectable
              style={[styles.notes, { color: theme.colors.onSurface }]}
            >
              {event.description}
            </Text>
          </ListSection>
        ) : null}

        {myRsvp !== null && (
          <Animated.View
            entering={FadeInDown.duration(350).delay(140)}
            style={styles.rsvpSection}
          >
            <Text
              accessibilityRole="header"
              style={[
                styles.rsvpTitle,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {t("agenda.event.areYouGoing")}
            </Text>
            <View style={styles.rsvpRow} accessibilityRole="radiogroup">
              {RSVP_CHOICES.map((status) => {
                const style = rsvpStyles[status];
                const selected = myRsvp === status;
                const busy = updatingRsvp === status;
                return (
                  <Pressable
                    key={status}
                    onPress={() => handleRsvp(status)}
                    disabled={!!updatingRsvp}
                    accessibilityRole="radio"
                    accessibilityLabel={style.label}
                    accessibilityState={{ checked: selected, busy }}
                    style={({ pressed }) => [
                      styles.rsvpButton,
                      {
                        backgroundColor: selected
                          ? `${style.color}1F`
                          : theme.dark
                            ? "rgba(255,255,255,0.08)"
                            : "rgba(0,0,0,0.05)",
                        opacity: pressed || busy ? 0.6 : 1,
                      },
                    ]}
                  >
                    <Ionicons
                      name={selected ? style.icon : rsvpStyles.pending.icon}
                      size={18}
                      color={
                        selected ? style.color : theme.colors.onSurfaceVariant
                      }
                    />
                    <Text
                      style={[
                        styles.rsvpText,
                        {
                          color: selected
                            ? style.color
                            : theme.colors.onSurface,
                        },
                      ]}
                    >
                      {style.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {myRsvp === "pending" && (
              <Text
                style={[
                  styles.rsvpFooter,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {t("agenda.event.notReplied")}
              </Text>
            )}
          </Animated.View>
        )}

        <ListSection
          title={t("agenda.event.participants")}
          aside={
            participants.length > 0
              ? t("agenda.event.goingOf", {
                  count: goingCount,
                  total: participants.length,
                })
              : undefined
          }
          delay={180}
        >
          {participants.length > 0 ? (
            participants.map((participant, index) => (
              <React.Fragment key={participant.id}>
                {index > 0 && <ListSeparator />}
                <ParticipantRow
                  participant={participant}
                  groupId={event.group_id}
                  isMe={participant.user_id === user?.id}
                  rsvp={rsvpStyles[participant.status]}
                />
              </React.Fragment>
            ))
          ) : (
            <View style={styles.emptyRow}>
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
                {t("agenda.event.nobodyInvited")}
              </Text>
            </View>
          )}
        </ListSection>
      </>
    );
  };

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
          {renderContent()}
        </ScrollView>

        <FloatingTopBar
          onBack={() => router.back()}
          right={
            canManage ? (
              <CircleButton
                icon="ellipsis-horizontal"
                label={t("agenda.event.options")}
                onPress={() => setMenuVisible(true)}
              />
            ) : undefined
          }
        />
      </BlurTargetView>

      <OptionsMenu
        visible={menuVisible}
        title={event?.title ?? ""}
        options={menuOptions}
        onDismiss={() => setMenuVisible(false)}
        blurTarget={backgroundRef}
      />

      <ConfirmDialog
        visible={confirmDelete}
        title={t("agenda.event.delete")}
        message={t("agenda.event.deleteConfirm", { title: event?.title ?? "" })}
        type="warning"
        confirmText={t("common.delete")}
        cancelText={t("common.cancel")}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setConfirmDelete(false)}
        blurTargetRef={backgroundRef}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 24 },

  summary: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    paddingHorizontal: 20,
    paddingVertical: 18,
    marginTop: 8,
  },
  summaryLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  colorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  summaryLabel: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 14,
  },
  summaryTitle: {
    fontFamily: "Archivo-Bold",
    fontSize: 26,
    lineHeight: 32,
    marginTop: 6,
    marginRight: 80,
  },
  summaryDetail: {
    fontFamily: "Archivo-Regular",
    fontSize: 14,
    marginTop: 4,
    marginRight: 80,
  },

  notes: {
    fontFamily: "Archivo-Regular",
    fontSize: 16,
    lineHeight: 22,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },

  rsvpSection: {
    marginTop: 24,
  },
  rsvpTitle: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 14,
    letterSpacing: 0.2,
    marginBottom: 8,
    marginHorizontal: 6,
  },
  rsvpRow: {
    flexDirection: "row",
    gap: 8,
  },
  rsvpButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 48,
    borderRadius: 24,
  },
  rsvpText: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 15,
  },
  rsvpFooter: {
    fontFamily: "Archivo-Regular",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 8,
    marginHorizontal: 6,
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

  skeletonSummary: {
    height: 116,
    borderRadius: 24,
    marginTop: 8,
  },
});
