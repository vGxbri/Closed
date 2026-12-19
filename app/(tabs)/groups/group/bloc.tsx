/**
 * Widget Bloc
 * Notas y listas compartidas del grupo: las fijadas arriba y el resto por fecha, con buscador.
 * Cada nota se desliza para fijarla o eliminarla, o se mantiene pulsada para ver sus opciones.
 */
import { Ionicons } from "@expo/vector-icons";
import { BlurTargetView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useFocusEffect } from "expo-router/react-navigation";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import type { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { groupNotesByDate, NoteRow } from "@/components/bloc/BlocRows";
import { CircleButton } from "@/components/ui/CircleButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CTAButton } from "@/components/ui/CTAButton";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import {
  ListEmpty,
  ListSection,
  ListSeparator,
  ListSkeleton,
} from "@/components/ui/ListSection";
import { MenuOption, OptionsMenu } from "@/components/ui/OptionsMenu";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { StepTitle } from "@/components/ui/StepTitle";
import { useAuth, useGroup } from "@/hooks";
import { isCached, useCachedState } from "@/lib/queryCache";
import { withoutImages } from "@/lib/richText";
import { realtimeChannel } from "@/lib/realtime";
import { notesService } from "@/services/notes.service";
import { Note } from "@/types/database";
import { t } from "@/lib/i18n";

// La nota nueva no se guarda hasta que tiene texto, así que el id lo pone el móvil (UUID v4)
const newNoteId = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    return (char === "x" ? random : (random % 4) + 8).toString(16);
  });

// Todo el texto de una nota, para buscar también dentro de ella
const searchableText = (note: Note) =>
  withoutImages(
    [
      note.title,
      ...(note.content ?? []).flatMap((block) => [
        block.value,
        ...(block.items ?? []).map((item) => item.text),
      ]),
    ].join(" "),
  ).toLowerCase();

export default function BlocScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { showSnackbar } = useSnackbar();
  const { user } = useAuth();
  const { group, isAdmin } = useGroup(id);
  const neutralFill = theme.dark
    ? "rgba(255,255,255,0.08)"
    : "rgba(0,0,0,0.05)";

  const canCreateNotes =
    isAdmin || (group?.settings?.allow_member_create_notes ?? true);

  const backgroundRef = React.useRef(null);
  // Las notas guardadas se pintan al momento y se refrescan por detrás: el
  // esqueleto solo sale la primera vez, sin nada que mostrar
  const [notes, setNotes] = useCachedState<Note[]>(`notes:${id}`, []);
  const [isLoading, setIsLoading] = useState(() => !isCached(`notes:${id}`));
  const [searchQuery, setSearchQuery] = useState("");
  const [menuNote, setMenuNote] = useState<Note | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);

  const openRowRef = useRef<SwipeableMethods | null>(null);
  const fetchSeqRef = useRef(0);
  const openingRef = useRef(false);

  const fetchNotes = useCallback(async () => {
    if (!id) return;
    // Con los avisos en directo se pueden cruzar dos lecturas: solo vale la última
    fetchSeqRef.current += 1;
    const seq = fetchSeqRef.current;
    try {
      const data = await notesService.getNotes(id);
      if (seq === fetchSeqRef.current) setNotes(data);
    } catch {
      showSnackbar(t("bloc.loadFailed"), "error");
    } finally {
      setIsLoading(false);
    }
  }, [id, setNotes, showSnackbar]);

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      openingRef.current = false;
      fetchNotes();

      const channel = realtimeChannel(`notes:${id}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notes",
            filter: `group_id=eq.${id}`,
          },
          () => fetchNotes(),
        )
        .on(
          "postgres_changes",
          // Los borrados no se pueden filtrar por grupo: solo traen el id
          { event: "DELETE", schema: "public", table: "notes" },
          (payload) => {
            const deletedId = (payload.old as { id?: string }).id;
            setNotes((prev) =>
              prev.some((n) => n.id === deletedId)
                ? prev.filter((n) => n.id !== deletedId)
                : prev,
            );
          },
        )
        .subscribe();

      return () => {
        channel.unsubscribe();
      };
    }, [fetchNotes, id, setNotes]),
  );

  const handleCreateNote = useCallback(() => {
    if (!id) return;
    if (!canCreateNotes) {
      showSnackbar(t("bloc.onlyAdmins"), "info");
      return;
    }
    // Dos toques seguidos abrirían dos notas
    if (openingRef.current) return;
    openingRef.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({
      pathname: "/groups/group/noteEditor",
      params: { id, noteId: newNoteId(), isNew: "true" },
    } as any);
  }, [id, router, showSnackbar, canCreateNotes]);

  const handleSwipeOpen = useCallback((row: SwipeableMethods | null) => {
    if (openRowRef.current !== row) openRowRef.current?.close();
    openRowRef.current = row;
  }, []);

  const handleOpenNote = useCallback(
    (note: Note) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      router.push({
        pathname: "/groups/group/noteEditor",
        params: { id, noteId: note.id },
      } as any);
    },
    [router, id],
  );

  const handleLongPress = useCallback((note: Note) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setMenuNote(note);
  }, []);

  const handleTogglePin = useCallback(
    async (note: Note) => {
      try {
        await notesService.togglePin(note.id, note.is_pinned);
        setNotes((prev) =>
          prev.map((n) =>
            n.id === note.id ? { ...n, is_pinned: !n.is_pinned } : n,
          ),
        );
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      } catch {
        showSnackbar(t("bloc.pinFailed"), "error");
      }
    },
    [setNotes, showSnackbar],
  );

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await notesService.deleteNote(target.group_id, target.id);
      setNotes((prev) => prev.filter((n) => n.id !== target.id));
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      showSnackbar(t("bloc.deleted"), "success");
    } catch {
      showSnackbar(t("bloc.deleteFailed"), "error");
    }
  }, [deleteTarget, setNotes, showSnackbar]);

  const filteredNotes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return notes;
    return notes.filter((note) => searchableText(note).includes(query));
  }, [notes, searchQuery]);

  const pinned = filteredNotes.filter((n) => n.is_pinned);
  const sections = groupNotesByDate(filteredNotes.filter((n) => !n.is_pinned));

  const canDelete = (note: Note) => note.created_by === user?.id || isAdmin;

  const menuOptions: MenuOption[] = menuNote
    ? [
        {
          label: menuNote.is_pinned ? t("bloc.unpin") : t("bloc.pin"),
          icon: menuNote.is_pinned ? "pin-outline" : "pin",
          action: () => handleTogglePin(menuNote),
        },
        ...(canDelete(menuNote)
          ? [
              {
                label: t("bloc.delete"),
                icon: "trash-outline" as const,
                isDestructive: true,
                action: () => setDeleteTarget(menuNote),
              },
            ]
          : []),
      ]
    : [];

  const renderNotes = (list: Note[]) =>
    list.map((note, index) => (
      <React.Fragment key={note.id}>
        {index > 0 && <ListSeparator inset={16} />}
        <NoteRow
          note={note}
          canDelete={canDelete(note)}
          onPress={handleOpenNote}
          onLongPress={handleLongPress}
          onTogglePin={handleTogglePin}
          onDelete={setDeleteTarget}
          onSwipeOpen={handleSwipeOpen}
        />
      </React.Fragment>
    ));

  const renderContent = () => {
    if (isLoading) return <ListSkeleton rows={4} />;

    if (notes.length === 0) {
      return (
        <ListEmpty
          icon="document-text-outline"
          tone="pink"
          title={t("bloc.empty.title")}
          message={t("bloc.empty.message")}
        >
          {canCreateNotes && (
            <CTAButton
              title={t("bloc.create")}
              iconName="add"
              onPress={handleCreateNote}
            />
          )}
        </ListEmpty>
      );
    }

    if (filteredNotes.length === 0) {
      return (
        <ListSection>
          <View style={styles.emptyRow} accessibilityLiveRegion="polite">
            <Ionicons
              name="search-outline"
              size={22}
              color={theme.colors.onSurfaceVariant}
            />
            <Text
              style={[
                styles.emptyText,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {t("bloc.noSearchResults", { query: searchQuery.trim() })}
            </Text>
          </View>
        </ListSection>
      );
    }

    return (
      <>
        {pinned.length > 0 && (
          <ListSection
            title={t("bloc.pinned")}
            aside={String(pinned.length)}
            delay={60}
          >
            {renderNotes(pinned)}
          </ListSection>
        )}
        {sections.map((section, index) => (
          <ListSection
            key={section.key}
            title={section.title}
            aside={String(section.notes.length)}
            delay={Math.min(60 + (index + (pinned.length ? 1 : 0)) * 40, 220)}
            footer={
              index === sections.length - 1 &&
              pinned.length === 0 &&
              !searchQuery
                ? t("bloc.footer")
                : undefined
            }
          >
            {renderNotes(section.notes)}
          </ListSection>
        ))}
      </>
    );
  };

  return (
    <>
      <BlurTargetView
        ref={backgroundRef}
        style={[styles.container, { backgroundColor: theme.colors.background }]}
      >
        <KeyboardAwareScrollView
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: insets.top + TOP_BAR_HEIGHT,
              paddingBottom: 32 + insets.bottom,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          bottomOffset={24}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.titleWrapper}>
            <StepTitle
              main={t("bloc.titleMain")}
              accent={t("bloc.titleAccent")}
              subtitle={
                !isLoading && notes.length > 0
                  ? t("bloc.noteCount", { count: notes.length })
                  : undefined
              }
            />
          </View>

          {!isLoading && notes.length > 0 && (
            <Animated.View
              entering={FadeInDown.duration(350)}
              style={[styles.search, { backgroundColor: neutralFill }]}
            >
              <Ionicons
                name="search"
                size={18}
                color={theme.colors.onSurfaceVariant}
              />
              <TextInput
                accessibilityLabel={t("bloc.search")}
                placeholder={t("common.search")}
                placeholderTextColor={theme.colors.onSurfaceVariant}
                value={searchQuery}
                onChangeText={setSearchQuery}
                returnKeyType="search"
                autoCorrect={false}
                selectionColor={theme.colors.primary}
                style={[styles.searchInput, { color: theme.colors.onSurface }]}
              />
              {searchQuery.length > 0 && (
                <Pressable
                  onPress={() => setSearchQuery("")}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.clearSearch")}
                  hitSlop={12}
                >
                  <Ionicons
                    name="close-circle"
                    size={18}
                    color={theme.colors.onSurfaceVariant}
                  />
                </Pressable>
              )}
            </Animated.View>
          )}

          {renderContent()}
        </KeyboardAwareScrollView>

        <FloatingTopBar
          onBack={() => router.back()}
          right={
            canCreateNotes && notes.length > 0 ? (
              <CircleButton
                icon="create-outline"
                label={t("bloc.new")}
                onPress={handleCreateNote}
              />
            ) : undefined
          }
        />
      </BlurTargetView>

      <OptionsMenu
        visible={!!menuNote}
        title={menuNote?.title.trim() || t("common.untitled")}
        options={menuOptions}
        onDismiss={() => setMenuNote(null)}
        blurTarget={backgroundRef}
      />

      <ConfirmDialog
        visible={!!deleteTarget}
        title={t("bloc.delete")}
        message={t("bloc.deleteConfirm", {
          title: deleteTarget?.title.trim() || t("common.untitled"),
        })}
        type="warning"
        confirmText={t("common.delete")}
        cancelText={t("common.cancel")}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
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

  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 44,
    borderRadius: 14,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    height: "100%",
    fontFamily: "Archivo-Regular",
    fontSize: 16,
  },

  emptyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  emptyText: {
    flex: 1,
    fontFamily: "Archivo-Regular",
    fontSize: 16,
    lineHeight: 21,
  },
});
