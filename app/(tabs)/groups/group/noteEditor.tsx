/**
 * Editor de notas del Bloc
 * Se escribe seguido, como en Notas de iOS: título, texto con formato, listas e imágenes en un
 * único campo nativo. La barra de formato actúa donde está el cursor y se queda encima del
 * teclado.
 */
import { Ionicons } from "@expo/vector-icons";
import { BlurTargetView } from "expo-blur";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Share, StyleSheet, View } from "react-native";
import {
  KeyboardEvents,
  useReanimatedKeyboardAnimation,
} from "react-native-keyboard-controller";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeIn, useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  FORMAT_BAR_HEIGHT,
  FORMAT_PANEL_HEIGHT,
  FormatBar,
} from "@/components/bloc/FormatBar";
import {
  isBlankDoc,
  NoteFormat,
  NoteInput,
  NoteInputHandle,
} from "@/components/bloc/NoteInput";
import { CircleButton } from "@/components/ui/CircleButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import { KEYBOARD_DISMISS_GAP } from "@/components/ui/KeyboardDismissButton";
import { MenuOption, OptionsMenu } from "@/components/ui/OptionsMenu";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { useWidgetTone } from "@/components/widgets/visuals";
import { useAuth, useGroup } from "@/hooks";
import { useNoteDocument } from "@/hooks/useNoteDocument";
import { t } from "@/lib/i18n";
import { toPlainText } from "@/lib/noteDocument";
import { uploadNoteImage } from "@/lib/noteImages";
import { trackUploads } from "@/lib/uploadProgress";

export default function NoteEditorScreen() {
  const {
    id,
    noteId,
    isNew: isNewParam,
  } = useLocalSearchParams<{ id: string; noteId: string; isNew?: string }>();
  const isNew = isNewParam === "true";
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const pink = useWidgetTone("pink");
  const { showSnackbar } = useSnackbar();
  const { user } = useAuth();
  const { isAdmin } = useGroup(id);
  const keyboard = useReanimatedKeyboardAnimation();
  const backgroundRef = useRef(null);

  const [menuVisible, setMenuVisible] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [format, setFormat] = useState<NoteFormat | null>(null);
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const inputRef = useRef<NoteInputHandle>(null);

  const { note, doc, docRef, isLoading, isUnsaved, update, togglePin, remove } =
    useNoteDocument(id, noteId, isNew, {
      onRemoteChange: () => inputRef.current?.refresh(),
      onLoadFailed: () => {
        showSnackbar(t("bloc.editor.loadFailed"), "error");
        router.back();
      },
      onSaveFailed: () => showSnackbar(t("bloc.editor.saveFailed"), "error"),
      onGone: () => {
        showSnackbar(t("bloc.editor.gone"), "info");
        router.back();
      },
    });

  useEffect(() => {
    const subscriptions = [
      KeyboardEvents.addListener("keyboardWillShow", ({ height }) =>
        setKeyboardHeight(height),
      ),
      KeyboardEvents.addListener("keyboardWillHide", () => {
        setKeyboardHeight(0);
        setIsPanelOpen(false);
      }),
    ];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);

  const addImages = useCallback(
    async (images: { uri: string; width: number; height: number }[]) => {
      setIsUploading(true);
      const paths: string[] = [];
      try {
        await trackUploads(
          images.length,
          async ({ onProgress, onFileDone }) => {
            for (const image of images) {
              paths.push(await uploadNoteImage(id, noteId, image, onProgress));
              onFileDone();
            }
          },
        );
      } catch {
        showSnackbar(t("bloc.editor.uploadFailed"), "error");
      }
      setIsUploading(false);
      // Las que sí han subido se ponen aunque falle alguna
      if (paths.length > 0) inputRef.current?.addImages(paths);
    },
    [id, noteId, showSnackbar],
  );

  const handlePickImage = useCallback(async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        selectionLimit: 10,
        quality: 1,
      });
      if (!result.canceled) await addImages(result.assets);
    } catch {
      showSnackbar(t("bloc.editor.uploadFailed"), "error");
    }
  }, [addImages, showSnackbar]);

  const handleOpenLink = useCallback(
    async (link: string) => {
      const url = /^www\./i.test(link) ? `https://${link}` : link;
      try {
        // Un enlace pegado puede ser cualquier cosa: solo se abren los de siempre
        if (!/^(https?|mailto|tel):/i.test(url)) throw new Error(url);
        await Linking.openURL(url);
      } catch {
        showSnackbar(t("bloc.editor.openLinkFailed"), "error");
      }
    },
    [showSnackbar],
  );

  const handleShare = useCallback(async () => {
    try {
      await Share.share({ message: toPlainText(docRef.current) });
    } catch {
      showSnackbar(t("bloc.editor.shareFailed"), "error");
    }
  }, [docRef, showSnackbar]);

  const handleDelete = useCallback(async () => {
    setShowDeleteDialog(false);
    try {
      await remove();
      showSnackbar(t("bloc.deleted"), "success");
      router.back();
    } catch {
      showSnackbar(t("bloc.deleteFailed"), "error");
    }
  }, [remove, showSnackbar, router]);

  const handleTogglePin = useCallback(async () => {
    try {
      await togglePin();
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {
      showSnackbar(t("bloc.pinFailed"), "error");
    }
  }, [togglePin, showSnackbar]);

  const canDelete = !!note && (note.created_by === user?.id || isAdmin);

  const menuOptions: MenuOption[] = [
    {
      label: note?.is_pinned ? t("bloc.unpin") : t("bloc.pin"),
      icon: note?.is_pinned ? "pin-outline" : "pin",
      action: handleTogglePin,
    },
    {
      label: t("bloc.editor.share"),
      icon: "share-outline",
      action: handleShare,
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

  // La barra sigue al teclado fotograma a fotograma, a la altura del botón de ocultarlo
  const closedBottom = Math.max(insets.bottom, 12);
  const toolbarKeyboardStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: -Math.max(
          closedBottom,
          Math.abs(keyboard.height.value) +
            KEYBOARD_DISMISS_GAP * keyboard.progress.value,
        ),
      },
    ],
  }));

  // Lo que tapan la barra y el teclado, para que la última línea se pueda ver entera
  const bottomInset =
    (keyboardHeight ? keyboardHeight + KEYBOARD_DISMISS_GAP : closedBottom) +
    FORMAT_BAR_HEIGHT +
    (isPanelOpen ? FORMAT_PANEL_HEIGHT : 0) +
    12;

  const renderSkeleton = () => {
    const fill = theme.dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)";
    return (
      <View
        style={[styles.skeleton, { paddingTop: insets.top + TOP_BAR_HEIGHT }]}
      >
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
  };

  const renderBarCenter = () => {
    if (isUnsaved) {
      return (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.unsavedText, { color: theme.colors.onSurfaceVariant }]}
        >
          {t("bloc.editor.unsaved")}
        </Text>
      );
    }
    if (!note?.is_pinned) return undefined;
    return (
      <Animated.View
        entering={FadeIn.duration(200)}
        style={[styles.pinnedChip, { backgroundColor: `${pink.accent}1F` }]}
      >
        <Ionicons name="pin" size={13} color={pink.text} />
        <Text style={[styles.pinnedText, { color: pink.text }]}>
          {t("bloc.editor.pinned")}
        </Text>
      </Animated.View>
    );
  };

  return (
    <>
      <BlurTargetView
        ref={backgroundRef}
        style={[styles.container, { backgroundColor: theme.colors.background }]}
      >
        {isLoading ? (
          renderSkeleton()
        ) : (
          <NoteInput
            ref={inputRef}
            initialDoc={doc}
            docRef={docRef}
            isEmpty={isBlankDoc(doc)}
            autoFocus={isNew}
            topInset={insets.top + TOP_BAR_HEIGHT}
            bottomInset={bottomInset}
            onChange={update}
            onFormatChange={setFormat}
            onPasteImages={addImages}
          />
        )}

        {!isLoading && (
          <Animated.View
            pointerEvents="box-none"
            style={[styles.toolbarWrap, toolbarKeyboardStyle]}
          >
            <FormatBar
              format={format}
              isPanelOpen={isPanelOpen}
              isUploading={isUploading}
              onTogglePanel={() => setIsPanelOpen((isOpen) => !isOpen)}
              onParagraph={(paragraph) =>
                inputRef.current?.setParagraph(paragraph)
              }
              onLetter={(letter) => inputRef.current?.toggleLetter(letter)}
              onTint={(tint, color) => inputRef.current?.setTint(tint, color)}
              onAddImage={handlePickImage}
              onOpenLink={handleOpenLink}
            />
          </Animated.View>
        )}

        <FloatingTopBar
          onBack={() => router.back()}
          center={renderBarCenter()}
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
        title={doc.title.trim() || t("common.untitled")}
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
  pinnedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: 13,
    marginTop: 9,
  },
  pinnedText: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 13,
  },

  toolbarWrap: {
    position: "absolute",
    bottom: 0,
    left: 20,
    right: 20,
  },

  unsavedText: {
    fontFamily: "Archivo-Medium",
    fontSize: 13,
    lineHeight: 44,
  },

  skeleton: {
    paddingHorizontal: 24,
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
