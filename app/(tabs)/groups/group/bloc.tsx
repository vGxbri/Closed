/**
 * Widget Bloc
 * Notas y listas compartidas del grupo en bloques agrupados: las fijadas arriba, buscador y
 * opciones de cada nota al mantenerla pulsada.
 */
import { Ionicons } from "@expo/vector-icons";
import { BlurTargetView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useFocusEffect } from "expo-router/react-navigation";
import React, { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NoteRow } from "@/components/bloc/BlocRows";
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
import { notesService } from "@/services/notes.service";
import { Note } from "@/types/database";

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

// Todo el texto de una nota, para buscar también dentro de ella
const searchableText = (note: Note) =>
  [
    note.title,
    ...(note.content ?? []).flatMap((block) => [
      block.value,
      ...(block.items ?? []).map((item) => item.text),
    ]),
  ]
    .join(" ")
    .toLowerCase();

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
  const [isCreating, setIsCreating] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [menuNote, setMenuNote] = useState<Note | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Note | null>(null);

  const fetchNotes = useCallback(async () => {
    if (!id) return;
    try {
      const data = await notesService.getNotes(id);
      setNotes(data);
    } catch {
      showSnackbar("No se pudieron cargar las notas", "error");
    } finally {
      setIsLoading(false);
    }
  }, [id, setNotes, showSnackbar]);

  useFocusEffect(
    useCallback(() => {
      fetchNotes();
    }, [fetchNotes]),
  );

  const handleCreateNote = useCallback(async () => {
    if (!id || isCreating) return;
    if (!canCreateNotes) {
      showSnackbar(
        "Solo los administradores pueden crear notas en este grupo",
        "info",
      );
      return;
    }
    try {
      setIsCreating(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const note = await notesService.createNote(id);
      router.push({
        pathname: "/groups/group/noteEditor",
        params: { id, noteId: note.id, isNew: "true" },
      } as any);
    } catch {
      showSnackbar("No se pudo crear la nota", "error");
    } finally {
      setIsCreating(false);
    }
  }, [id, isCreating, router, showSnackbar, canCreateNotes]);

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
        showSnackbar("No se pudo fijar la nota", "error");
      }
    },
    [setNotes, showSnackbar],
  );

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    try {
      await notesService.deleteNote(target.id);
      setNotes((prev) => prev.filter((n) => n.id !== target.id));
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      showSnackbar("Nota eliminada", "success");
    } catch {
      showSnackbar("No se pudo eliminar la nota", "error");
    }
  }, [deleteTarget, setNotes, showSnackbar]);

  const filteredNotes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return notes;
    return notes.filter((note) => searchableText(note).includes(query));
  }, [notes, searchQuery]);

  const pinned = filteredNotes.filter((n) => n.is_pinned);
  const others = filteredNotes.filter((n) => !n.is_pinned);

  const menuOptions: MenuOption[] = menuNote
    ? [
        {
          label: menuNote.is_pinned ? "Dejar de fijar" : "Fijar arriba",
          icon: menuNote.is_pinned ? "pin-outline" : "pin",
          action: () => handleTogglePin(menuNote),
        },
        ...(menuNote.created_by === user?.id || isAdmin
          ? [
              {
                label: "Eliminar nota",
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
        {index > 0 && <ListSeparator />}
        <NoteRow
          note={note}
          onPress={handleOpenNote}
          onLongPress={handleLongPress}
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
          title="Sin notas todavía"
          message="Listas de la compra, ideas para el viaje o lo que tengáis que recordar entre todos."
        >
          {canCreateNotes && (
            <CTAButton
              title="Crear nota"
              iconName="add"
              onPress={handleCreateNote}
              loading={isCreating}
              loadingText="Creando..."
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
              Ninguna nota contiene «{searchQuery.trim()}»
            </Text>
          </View>
        </ListSection>
      );
    }

    return (
      <>
        {pinned.length > 0 && (
          <ListSection title="Fijadas" aside={String(pinned.length)} delay={60}>
            {renderNotes(pinned)}
          </ListSection>
        )}
        {others.length > 0 && (
          <ListSection
            title={pinned.length > 0 ? "Notas" : "Todas"}
            aside={String(others.length)}
            delay={pinned.length > 0 ? 100 : 60}
            footer={
              pinned.length === 0 && !searchQuery
                ? "Mantén pulsada una nota para fijarla arriba o eliminarla."
                : undefined
            }
          >
            {renderNotes(others)}
          </ListSection>
        )}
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
              main="Bloc de"
              accent="notas"
              subtitle={
                !isLoading && notes.length > 0
                  ? plural(notes.length, "nota", "notas")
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
                accessibilityLabel="Buscar notas"
                placeholder="Buscar"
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
                  accessibilityLabel="Borrar búsqueda"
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
                label="Nueva nota"
                onPress={handleCreateNote}
              />
            ) : undefined
          }
        />
      </BlurTargetView>

      <OptionsMenu
        visible={!!menuNote}
        title={menuNote?.title.trim() || "Sin título"}
        options={menuOptions}
        onDismiss={() => setMenuNote(null)}
        blurTarget={backgroundRef}
      />

      <ConfirmDialog
        visible={!!deleteTarget}
        title="Eliminar nota"
        message={`¿Eliminar «${deleteTarget?.title.trim() || "Sin título"}»? Desaparecerá para todo el grupo y no se puede deshacer.`}
        type="warning"
        confirmText="Eliminar"
        cancelText="Cancelar"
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
