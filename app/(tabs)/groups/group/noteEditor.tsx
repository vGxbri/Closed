/**
 * Editor de notas del Bloc
 * Título, bloques de texto, subtítulos y listas con casillas. Se guarda solo mientras se
 * escribe; la barra de cristal de abajo añade bloques y se queda encima del teclado.
 */
import { Ionicons } from "@expo/vector-icons";
import { BlurTargetView } from "expo-blur";
import {
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";
import Animated, {
  FadeIn,
  FadeInDown,
  interpolate,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CircleButton } from "@/components/ui/CircleButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import {
  KEYBOARD_DISMISS_GAP,
  KEYBOARD_DISMISS_RIGHT,
  KEYBOARD_DISMISS_SIZE,
} from "@/components/ui/KeyboardDismissButton";
import { MenuOption, OptionsMenu } from "@/components/ui/OptionsMenu";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { useWidgetTone } from "@/components/widgets/visuals";
import { useAuth, useGroup } from "@/hooks";
import { notesService } from "@/services/notes.service";
import { ChecklistItem, Note, NoteBlock } from "@/types/database";
import { t } from "@/lib/i18n";

const glassAvailable = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

const genId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// Separador de la lista: empieza después de la casilla
const CHECK_INSET = 14 + 24 + 12;

interface TextBlockProps {
  block: NoteBlock;
  onChangeValue: (value: string) => void;
  onRemove: () => void;
  autoFocus?: boolean;
}

const TextBlockEditor = React.memo<TextBlockProps>(
  ({ block, onChangeValue, onRemove, autoFocus }) => {
    const theme = useTheme();
    const isHeading = block.type === "heading";

    return (
      <View style={styles.textBlock}>
        <TextInput
          accessibilityLabel={
            isHeading ? t("bloc.editor.heading") : t("bloc.editor.text")
          }
          style={[
            isHeading ? styles.headingInput : styles.textInput,
            { color: theme.colors.onSurface },
          ]}
          placeholder={
            isHeading ? t("bloc.editor.heading") : t("bloc.editor.writeHere")
          }
          placeholderTextColor={theme.colors.onSurfaceVariant}
          selectionColor={theme.colors.primary}
          value={block.value}
          onChangeText={onChangeValue}
          multiline
          autoFocus={autoFocus}
          textAlignVertical="top"
        />
        <Pressable
          onPress={onRemove}
          accessibilityRole="button"
          accessibilityLabel={
            isHeading
              ? t("bloc.editor.removeHeading")
              : t("bloc.editor.removeText")
          }
          hitSlop={10}
          style={styles.removeButton}
        >
          <Ionicons
            name="close-circle"
            size={18}
            color={theme.colors.outline}
          />
        </Pressable>
      </View>
    );
  },
);
TextBlockEditor.displayName = "TextBlockEditor";

interface ChecklistBlockProps {
  block: NoteBlock;
  onUpdateItems: (items: ChecklistItem[]) => void;
  onRemove: () => void;
  autoFocus?: boolean;
}

// Lista con casillas en un bloque agrupado, como las de Notas de iOS
const ChecklistBlockEditor = React.memo<ChecklistBlockProps>(
  ({ block, onUpdateItems, onRemove, autoFocus }) => {
    const theme = useTheme();
    const items = block.items || [];
    const [newItemText, setNewItemText] = useState("");
    const inputRef = useRef<TextInput>(null);
    const checked = items.filter((i) => i.checked).length;

    const toggleItem = (itemId: string) => {
      Haptics.selectionAsync();
      onUpdateItems(
        items.map((i) => (i.id === itemId ? { ...i, checked: !i.checked } : i)),
      );
    };

    const updateItemText = (itemId: string, text: string) =>
      onUpdateItems(items.map((i) => (i.id === itemId ? { ...i, text } : i)));

    const removeItem = (itemId: string) =>
      onUpdateItems(items.filter((i) => i.id !== itemId));

    const addItem = () => {
      if (!newItemText.trim()) return;
      onUpdateItems([
        ...items,
        { id: genId(), text: newItemText.trim(), checked: false },
      ]);
      setNewItemText("");
      setTimeout(() => inputRef.current?.focus(), 100);
    };

    const separator = (
      <View
        style={[
          styles.separator,
          { backgroundColor: theme.colors.outlineVariant },
        ]}
      />
    );

    return (
      <View style={styles.checklistBlock}>
        <View style={styles.checklistHeader}>
          <Text
            style={[
              styles.checklistTitle,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {t("bloc.editor.list")}
            {items.length > 0
              ? ` · ${t("bloc.progress", { checked, total: items.length })}`
              : ""}
          </Text>
          <Pressable
            onPress={onRemove}
            accessibilityRole="button"
            accessibilityLabel={t("bloc.editor.removeList")}
            hitSlop={10}
          >
            <Ionicons
              name="close-circle"
              size={18}
              color={theme.colors.outline}
            />
          </Pressable>
        </View>

        <SquircleView
          style={[
            styles.checklistCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.outlineVariant,
            },
          ]}
          cornerSmoothing={1}
        >
          {items.map((item, index) => (
            <React.Fragment key={item.id}>
              {index > 0 && separator}
              <View style={styles.checkRow}>
                <Pressable
                  onPress={() => toggleItem(item.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: item.checked }}
                  accessibilityLabel={item.text || t("bloc.editor.emptyItem")}
                  hitSlop={10}
                >
                  <Ionicons
                    name={item.checked ? "checkmark-circle" : "ellipse-outline"}
                    size={24}
                    color={
                      item.checked ? theme.colors.primary : theme.colors.outline
                    }
                  />
                </Pressable>
                <TextInput
                  accessibilityLabel={t("bloc.editor.itemText")}
                  style={[
                    styles.checkInput,
                    {
                      color: item.checked
                        ? theme.colors.onSurfaceVariant
                        : theme.colors.onSurface,
                      textDecorationLine: item.checked
                        ? "line-through"
                        : "none",
                    },
                  ]}
                  value={item.text}
                  onChangeText={(text) => updateItemText(item.id, text)}
                  placeholder={t("bloc.editor.item")}
                  placeholderTextColor={theme.colors.onSurfaceVariant}
                  selectionColor={theme.colors.primary}
                />
                <Pressable
                  onPress={() => removeItem(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={t("bloc.editor.removeName", {
                    name: item.text || t("bloc.editor.itemLower"),
                  })}
                  hitSlop={10}
                >
                  <Ionicons
                    name="close"
                    size={18}
                    color={theme.colors.onSurfaceVariant}
                  />
                </Pressable>
              </View>
            </React.Fragment>
          ))}

          {items.length > 0 && separator}
          <View style={styles.checkRow}>
            <Ionicons
              name="add-circle"
              size={24}
              color={theme.colors.primary}
            />
            <TextInput
              ref={inputRef}
              accessibilityLabel={t("bloc.editor.addItemToList")}
              style={[styles.checkInput, { color: theme.colors.onSurface }]}
              placeholder={t("bloc.editor.addItem")}
              placeholderTextColor={theme.colors.onSurfaceVariant}
              selectionColor={theme.colors.primary}
              value={newItemText}
              onChangeText={setNewItemText}
              onSubmitEditing={addItem}
              submitBehavior="submit"
              returnKeyType="done"
              autoFocus={autoFocus}
            />
          </View>
        </SquircleView>
      </View>
    );
  },
);
ChecklistBlockEditor.displayName = "ChecklistBlockEditor";

interface ToolbarButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}

function ToolbarButton({ icon, label, onPress }: ToolbarButtonProps) {
  const theme = useTheme();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("bloc.editor.addName", {
        name: label.toLowerCase(),
      })}
      style={({ pressed }) => [
        styles.toolbarButton,
        { opacity: pressed ? 0.55 : 1 },
      ]}
    >
      <Ionicons name={icon} size={20} color={theme.colors.onSurface} />
      <Text style={[styles.toolbarLabel, { color: theme.colors.onSurface }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function NoteEditorScreen() {
  const { id, noteId, isNew } = useLocalSearchParams<{
    id: string;
    noteId: string;
    isNew?: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const pink = useWidgetTone("pink");
  const { showSnackbar } = useSnackbar();
  const { user } = useAuth();
  const { isAdmin } = useGroup(id);
  const keyboard = useReanimatedKeyboardAnimation();
  const backgroundRef = useRef(null);

  const [note, setNote] = useState<Note | null>(null);
  const [title, setTitle] = useState("");
  const [blocks, setBlocks] = useState<NoteBlock[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [lastFocusedBlockId, setLastFocusedBlockId] = useState<string | null>(
    null,
  );

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasChangesRef = useRef(false);

  const unmountStateRef = useRef({ title: "", blocks: [] as NoteBlock[] });

  useEffect(() => {
    unmountStateRef.current = { title, blocks };
  }, [title, blocks]);

  useEffect(() => {
    if (!noteId) return;
    let mounted = true;

    const load = async () => {
      try {
        const data = await notesService.getNote(noteId);
        if (mounted && data) {
          setNote(data);
          setTitle(data.title);
          setBlocks(data.content);
        }
      } catch {
        showSnackbar(t("bloc.editor.loadFailed"), "error");
      } finally {
        if (mounted) setIsLoading(false);
      }
    };
    load();

    return () => {
      mounted = false;
    };
  }, [noteId, showSnackbar]);

  const triggerSave = useCallback(
    (newTitle: string, newBlocks: NoteBlock[]) => {
      if (!noteId) return;
      hasChangesRef.current = true;

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);

      saveTimerRef.current = setTimeout(async () => {
        try {
          setIsSaving(true);
          await notesService.updateNote(noteId, {
            title: newTitle,
            content: newBlocks,
          });
          hasChangesRef.current = false;
        } catch {
        } finally {
          setIsSaving(false);
        }
      }, 1500);
    },
    [noteId],
  );

  // Guardar al salir si hay cambios; borrar si es nota nueva y vacía
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);

      if (!noteId) return;

      const { title: finalTitle, blocks: finalBlocks } =
        unmountStateRef.current;

      const isEmpty =
        !finalTitle.trim() &&
        finalBlocks.every((b) => {
          if (b.type === "checklist") return !b.items || b.items.length === 0;
          return !b.value.trim();
        });

      if (isEmpty && isNew === "true") {
        notesService.deleteNote(noteId).catch(() => {});
      } else if (hasChangesRef.current) {
        notesService
          .updateNote(noteId, { title: finalTitle, content: finalBlocks })
          .catch(() => {});
      }
    };
  }, [noteId, isNew]);

  const handleTitleChange = useCallback(
    (text: string) => {
      setTitle(text);
      triggerSave(text, blocks);
    },
    [blocks, triggerSave],
  );

  const updateBlock = useCallback(
    (blockId: string, updates: Partial<NoteBlock>) => {
      setBlocks((prev) => {
        const next = prev.map((b) =>
          b.id === blockId ? { ...b, ...updates } : b,
        );
        triggerSave(title, next);
        return next;
      });
    },
    [title, triggerSave],
  );

  const removeBlock = useCallback(
    (blockId: string) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setBlocks((prev) => {
        const next = prev.filter((b) => b.id !== blockId);
        triggerSave(title, next);
        return next;
      });
    },
    [title, triggerSave],
  );

  const addBlock = useCallback(
    (type: NoteBlock["type"]) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const newBlock: NoteBlock = {
        id: genId(),
        type,
        value: "",
        ...(type === "checklist" ? { items: [] } : {}),
      };
      setBlocks((prev) => {
        const next = [...prev, newBlock];
        triggerSave(title, next);
        return next;
      });
      setLastFocusedBlockId(newBlock.id);
    },
    [title, triggerSave],
  );

  const handleDelete = useCallback(async () => {
    if (!noteId) return;
    setShowDeleteDialog(false);
    try {
      // Cancelar guardado pendiente
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      hasChangesRef.current = false;

      await notesService.deleteNote(noteId);
      showSnackbar(t("bloc.deleted"), "success");
      router.back();
    } catch {
      showSnackbar(t("bloc.deleteFailed"), "error");
    }
  }, [noteId, showSnackbar, router]);

  const handleTogglePin = useCallback(async () => {
    if (!note) return;
    try {
      await notesService.togglePin(note.id, note.is_pinned);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setNote((prev) =>
        prev ? { ...prev, is_pinned: !prev.is_pinned } : prev,
      );
    } catch {
      showSnackbar(t("bloc.pinFailed"), "error");
    }
  }, [note, showSnackbar]);

  const canDelete = useMemo(() => {
    if (!note || !user) return false;
    return note.created_by === user.id || isAdmin;
  }, [note, user, isAdmin]);

  const menuOptions: MenuOption[] = [
    {
      label: note?.is_pinned ? t("bloc.unpin") : t("bloc.pin"),
      icon: note?.is_pinned ? "pin-outline" : "pin",
      action: handleTogglePin,
    },
    ...(canDelete
      ? [
          {
            label: t("bloc.delete"),
            icon: "trash-outline" as const,
            isDestructive: true,
            action: () => setShowDeleteDialog(true),
          },
        ]
      : []),
  ];

  // La barra sigue al teclado fotograma a fotograma y se queda a la altura del botón de ocultarlo
  const closedBottom = Math.max(insets.bottom, 12);
  const toolbarKeyboardStyle = useAnimatedStyle(() => {
    const keyboardHeight = Math.abs(keyboard.height.value);
    const progress = keyboard.progress.value;
    return {
      paddingBottom: Math.max(
        closedBottom,
        keyboardHeight + KEYBOARD_DISMISS_GAP * progress,
      ),
      paddingRight: interpolate(
        progress,
        [0, 1],
        [24, KEYBOARD_DISMISS_RIGHT + KEYBOARD_DISMISS_SIZE + 10],
      ),
    };
  });

  const toolbarButtons = (
    <>
      <ToolbarButton
        icon="text-outline"
        label={t("bloc.editor.text")}
        onPress={() => addBlock("text")}
      />
      <ToolbarButton
        icon="text"
        label={t("bloc.editor.heading")}
        onPress={() => addBlock("heading")}
      />
      <ToolbarButton
        icon="checkbox-outline"
        label={t("bloc.editor.list")}
        onPress={() => addBlock("checklist")}
      />
    </>
  );

  const renderEditor = () => {
    if (isLoading) {
      const fill = theme.dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)";
      return (
        <View style={styles.skeleton}>
          <View style={[styles.skeletonTitle, { backgroundColor: fill }]} />
          <View style={[styles.skeletonLine, { backgroundColor: fill }]} />
          <View
            style={[
              styles.skeletonLine,
              styles.skeletonLineShort,
              { backgroundColor: fill },
            ]}
          />
        </View>
      );
    }

    return (
      <>
        {note?.is_pinned && (
          <Animated.View
            entering={FadeIn.duration(200)}
            style={[styles.pinnedChip, { backgroundColor: `${pink.accent}1F` }]}
          >
            <Ionicons name="pin" size={13} color={pink.text} />
            <Text style={[styles.pinnedText, { color: pink.text }]}>
              {t("bloc.editor.pinned")}
            </Text>
          </Animated.View>
        )}

        <TextInput
          accessibilityLabel={t("bloc.editor.titleLabel")}
          style={[styles.titleInput, { color: theme.colors.onSurface }]}
          placeholder={t("agenda.form.titlePlaceholder")}
          placeholderTextColor={theme.colors.onSurfaceVariant}
          selectionColor={theme.colors.primary}
          value={title}
          onChangeText={handleTitleChange}
          autoFocus={isNew === "true"}
          multiline
          maxLength={200}
        />

        {blocks.map((block, index) => (
          <Animated.View
            key={block.id}
            entering={FadeInDown.duration(250).delay(Math.min(index, 6) * 30)}
          >
            {block.type === "checklist" ? (
              <ChecklistBlockEditor
                block={block}
                onUpdateItems={(items) => updateBlock(block.id, { items })}
                onRemove={() => removeBlock(block.id)}
                autoFocus={block.id === lastFocusedBlockId}
              />
            ) : (
              <TextBlockEditor
                block={block}
                onChangeValue={(value) => updateBlock(block.id, { value })}
                onRemove={() => removeBlock(block.id)}
                autoFocus={block.id === lastFocusedBlockId}
              />
            )}
          </Animated.View>
        ))}

        {blocks.length === 0 && (
          <Pressable
            onPress={() => addBlock("text")}
            accessibilityRole="button"
            accessibilityLabel={t("bloc.editor.startWriting")}
            style={styles.emptyHint}
          >
            <Text
              style={[
                styles.textInput,
                { color: theme.colors.onSurfaceVariant },
              ]}
            >
              {t("bloc.editor.emptyHint")}
            </Text>
          </Pressable>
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
        <ScrollView
          style={styles.container}
          contentContainerStyle={[
            styles.content,
            { paddingTop: insets.top + TOP_BAR_HEIGHT },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {renderEditor()}
        </ScrollView>

        {/* Barra para añadir bloques: encima del teclado, a la altura del botón de ocultarlo */}
        {!isLoading && (
          <Animated.View style={[styles.toolbarWrap, toolbarKeyboardStyle]}>
            {glassAvailable ? (
              <GlassView style={styles.toolbar} glassEffectStyle="regular">
                {toolbarButtons}
              </GlassView>
            ) : (
              <View
                style={[
                  styles.toolbar,
                  styles.toolbarSolid,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.outlineVariant,
                  },
                ]}
              >
                {toolbarButtons}
              </View>
            )}
          </Animated.View>
        )}

        <FloatingTopBar
          onBack={() => router.back()}
          center={
            isSaving ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[
                  styles.savingText,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {t("bloc.editor.saving")}
              </Text>
            ) : undefined
          }
          right={
            note ? (
              <CircleButton
                icon="ellipsis-horizontal"
                label={t("bloc.editor.options")}
                onPress={() => setMenuVisible(true)}
              />
            ) : undefined
          }
        />
      </BlurTargetView>

      <OptionsMenu
        visible={menuVisible}
        title={title.trim() || t("common.untitled")}
        options={menuOptions}
        onDismiss={() => setMenuVisible(false)}
        blurTarget={backgroundRef}
      />

      <ConfirmDialog
        visible={showDeleteDialog}
        title={t("bloc.delete")}
        message={t("bloc.editor.deleteMessage")}
        type="warning"
        confirmText={t("common.delete")}
        cancelText={t("common.cancel")}
        onConfirm={handleDelete}
        onCancel={() => setShowDeleteDialog(false)}
        blurTargetRef={backgroundRef}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingHorizontal: 24,
    paddingBottom: 24,
  },

  pinnedChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: 13,
    marginBottom: 6,
  },
  pinnedText: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 13,
  },

  titleInput: {
    fontFamily: "Archivo-Bold",
    fontSize: 28,
    lineHeight: 34,
    paddingVertical: 6,
    marginBottom: 10,
  },

  textBlock: {
    marginBottom: 14,
  },
  textInput: {
    fontFamily: "Archivo-Regular",
    fontSize: 17,
    lineHeight: 24,
    paddingRight: 30,
    minHeight: 32,
  },
  headingInput: {
    fontFamily: "Archivo-Bold",
    fontSize: 21,
    lineHeight: 27,
    paddingRight: 30,
    minHeight: 32,
  },
  removeButton: {
    position: "absolute",
    top: 4,
    right: 0,
  },

  checklistBlock: {
    marginTop: 4,
    marginBottom: 18,
  },
  checklistHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
    marginHorizontal: 6,
  },
  checklistTitle: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 14,
    letterSpacing: 0.2,
  },
  checklistCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  checkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  checkInput: {
    flex: 1,
    fontFamily: "Archivo-Regular",
    fontSize: 16,
    paddingVertical: 12,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: CHECK_INSET,
  },

  emptyHint: {
    paddingVertical: 4,
  },

  toolbarWrap: {
    paddingLeft: 24,
    paddingTop: 8,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 6,
  },
  toolbarSolid: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  toolbarButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 44,
    paddingHorizontal: 10,
  },
  toolbarLabel: {
    fontFamily: "Archivo-Medium",
    fontSize: 14,
  },

  savingText: {
    fontFamily: "Archivo-Medium",
    fontSize: 13,
    lineHeight: 44,
  },

  skeleton: {
    gap: 14,
  },
  skeletonTitle: {
    width: "60%",
    height: 30,
    borderRadius: 10,
    marginBottom: 10,
  },
  skeletonLine: {
    width: "90%",
    height: 14,
    borderRadius: 7,
  },
  skeletonLineShort: {
    width: "50%",
  },
});
