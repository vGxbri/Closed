/**
 * Añadir plan
 * Título y notas, categoría en una lista de opción única y foto de portada opcional.
 * Se abre como hoja modal, igual que crear gasto o evento.
 */
import { Ionicons } from "@expo/vector-icons";
import { BlurTargetView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { PLAN_CATEGORIES, planCategory } from "@/components/planes/PlanRows";
import { CircleButton } from "@/components/ui/CircleButton";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CTAButton } from "@/components/ui/CTAButton";
import {
  KEYBOARD_DISMISS_RIGHT,
  KEYBOARD_DISMISS_SIZE,
} from "@/components/ui/KeyboardDismissButton";
import {
  LIST_INFO_SEPARATOR_INSET,
  LIST_SEPARATOR_INSET,
  ListSection,
  ListSeparator,
} from "@/components/ui/ListSection";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { StepTitle } from "@/components/ui/StepTitle";
import { useWidgetTone } from "@/components/widgets/visuals";
import { useKeyboardHeight } from "@/hooks/useKeyboardHeight";
import { bucketListService } from "@/services/bucketList.service";
import { BucketListCategory } from "@/types/database";

export default function CreateBucketItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const blue = useWidgetTone("blue");
  const { showSnackbar } = useSnackbar();
  const backgroundRef = useRef(null);
  const notesRef = useRef<TextInput>(null);
  const keyboardHeight = useKeyboardHeight();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<BucketListCategory>("other");
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const canSave = !!title.trim();
  const selectedCategory = planCategory(category);

  const handlePickImage = useCallback(async () => {
    Keyboard.dismiss();
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      setImageUri(result.assets[0].uri);
    }
  }, []);

  const handleSave = useCallback(async () => {
    if (!canSave || !id || isSaving) return;

    try {
      setIsSaving(true);
      Keyboard.dismiss();

      let uploadedImageUrl: string | undefined;
      if (imageUri) {
        uploadedImageUrl = await bucketListService.uploadItemImage(
          id,
          imageUri,
        );
      }

      await bucketListService.createItem({
        group_id: id,
        title: title.trim(),
        description: description.trim() || undefined,
        category,
        image_url: uploadedImageUrl,
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showSnackbar("Plan añadido", "success");
      router.back();
    } catch {
      setErrorMessage("Revisa la conexión e inténtalo de nuevo.");
    } finally {
      setIsSaving(false);
    }
  }, [
    canSave,
    id,
    isSaving,
    imageUri,
    title,
    description,
    category,
    showSnackbar,
    router,
  ]);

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
              label="Cerrar"
              onPress={() => router.back()}
            />
          </View>

          {/* El margen inferior va aquí y no en SafeAreaView: el pie lo descuenta
              al subir con el teclado y los dos valores deben coincidir */}
          <KeyboardAvoidingView
            behavior="height"
            enabled={Platform.OS === "android"}
            style={[styles.container, { marginBottom: insets.bottom }]}
          >
            <ScrollView
              contentContainerStyle={styles.content}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.titleWrapper}>
                <StepTitle main="Nuevo" accent="plan" />
              </View>

              {/* Título con la ficha de la categoría elegida, y notas */}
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
                    <SquircleView
                      style={[
                        styles.titleChip,
                        { backgroundColor: `${blue.accent}1F` },
                      ]}
                      cornerSmoothing={1}
                    >
                      <Ionicons
                        name={selectedCategory.icon}
                        size={22}
                        color={blue.text}
                      />
                    </SquircleView>
                    <TextInput
                      accessibilityLabel="Qué queréis hacer"
                      placeholder="¿Qué queréis hacer?"
                      placeholderTextColor={theme.colors.onSurfaceVariant}
                      value={title}
                      onChangeText={setTitle}
                      maxLength={100}
                      autoFocus
                      returnKeyType="next"
                      submitBehavior="submit"
                      onSubmitEditing={() => notesRef.current?.focus()}
                      selectionColor={theme.colors.primary}
                      style={[
                        styles.titleInput,
                        { color: theme.colors.onSurface },
                      ]}
                    />
                  </View>
                  <ListSeparator inset={16} />
                  <View style={[styles.fieldRow, styles.notesRow]}>
                    <Ionicons
                      name="document-text-outline"
                      size={22}
                      color={theme.colors.onSurfaceVariant}
                      style={styles.notesIcon}
                    />
                    <TextInput
                      ref={notesRef}
                      accessibilityLabel="Notas"
                      placeholder="Notas: dónde, cuándo, un enlace… (opcional)"
                      placeholderTextColor={theme.colors.onSurfaceVariant}
                      value={description}
                      onChangeText={setDescription}
                      maxLength={300}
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

              <ListSection title="Categoría" delay={80}>
                <View accessibilityRole="radiogroup">
                  {PLAN_CATEGORIES.map((option, index) => {
                    const selected = category === option.key;
                    return (
                      <React.Fragment key={option.key}>
                        {index > 0 && (
                          <ListSeparator inset={LIST_SEPARATOR_INSET} />
                        )}
                        <Pressable
                          onPress={() => {
                            if (selected) return;
                            Haptics.selectionAsync();
                            setCategory(option.key);
                          }}
                          accessibilityRole="radio"
                          accessibilityLabel={option.label}
                          accessibilityState={{ checked: selected }}
                          style={({ pressed }) => [
                            styles.row,
                            { opacity: pressed ? 0.55 : 1 },
                          ]}
                        >
                          <SquircleView
                            style={[
                              styles.chip,
                              { backgroundColor: `${blue.accent}1F` },
                            ]}
                            cornerSmoothing={1}
                          >
                            <Ionicons
                              name={option.icon}
                              size={18}
                              color={blue.text}
                            />
                          </SquircleView>
                          <Text
                            style={[
                              styles.rowTitle,
                              { color: theme.colors.onSurface },
                            ]}
                          >
                            {option.label}
                          </Text>
                          {selected && (
                            <Ionicons
                              name="checkmark"
                              size={22}
                              color={theme.colors.primary}
                            />
                          )}
                        </Pressable>
                      </React.Fragment>
                    );
                  })}
                </View>
              </ListSection>

              <ListSection
                title="Foto"
                footer="Opcional. Sale junto al plan en la lista."
                delay={120}
              >
                {imageUri ? (
                  <>
                    <Image
                      source={{ uri: imageUri }}
                      style={styles.preview}
                      contentFit="cover"
                      accessibilityIgnoresInvertColors
                      accessibilityLabel="Foto del plan"
                    />
                    <Pressable
                      onPress={handlePickImage}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.actionRow,
                        { opacity: pressed ? 0.55 : 1 },
                      ]}
                    >
                      <Ionicons
                        name="image-outline"
                        size={22}
                        color={theme.colors.primary}
                      />
                      <Text
                        style={[
                          styles.actionText,
                          { color: theme.colors.primary },
                        ]}
                      >
                        Cambiar foto
                      </Text>
                    </Pressable>
                    <ListSeparator inset={LIST_INFO_SEPARATOR_INSET} />
                    <Pressable
                      onPress={() => {
                        Haptics.selectionAsync();
                        setImageUri(null);
                      }}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.actionRow,
                        { opacity: pressed ? 0.55 : 1 },
                      ]}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={22}
                        color={theme.colors.error}
                      />
                      <Text
                        style={[
                          styles.actionText,
                          { color: theme.colors.error },
                        ]}
                      >
                        Quitar foto
                      </Text>
                    </Pressable>
                  </>
                ) : (
                  <Pressable
                    onPress={handlePickImage}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.actionRow,
                      { opacity: pressed ? 0.55 : 1 },
                    ]}
                  >
                    <Ionicons
                      name="image-outline"
                      size={22}
                      color={theme.colors.primary}
                    />
                    <Text
                      style={[
                        styles.actionText,
                        { color: theme.colors.primary },
                      ]}
                    >
                      Añadir foto
                    </Text>
                  </Pressable>
                )}
              </ListSection>
            </ScrollView>

            {/* El botón se queda pegado encima del teclado; lo de arriba se desplaza si no cabe */}
            <View
              style={[
                styles.footer,
                {
                  paddingBottom:
                    12 + Math.max(0, keyboardHeight - insets.bottom),
                },
                // Con el teclado abierto, hueco a la derecha para el botón de ocultarlo
                keyboardHeight > 0 && {
                  paddingRight:
                    KEYBOARD_DISMISS_RIGHT + KEYBOARD_DISMISS_SIZE + 10,
                },
              ]}
            >
              <CTAButton
                title="Añadir plan"
                loadingText={imageUri ? "Subiendo..." : "Guardando..."}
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
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </BlurTargetView>

      <ConfirmDialog
        visible={!!errorMessage}
        title="No se pudo guardar"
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
  titleChip: {
    width: 44,
    height: 44,
    borderRadius: 15,
    justifyContent: "center",
    alignItems: "center",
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

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  chip: {
    width: 36,
    height: 36,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  rowTitle: {
    flex: 1,
    fontFamily: "Archivo-SemiBold",
    fontSize: 16,
  },

  preview: {
    width: "100%",
    aspectRatio: 16 / 9,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 52,
    paddingHorizontal: 16,
  },
  actionText: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 16,
  },

  footer: {
    paddingHorizontal: 24,
    paddingTop: 12,
  },
});
