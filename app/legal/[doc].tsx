/**
 * Texto legal
 * Términos de uso o política de privacidad, accesibles también sin sesión.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import React from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FloatingTopBar, TOP_BAR_HEIGHT } from "@/components/ui/FloatingTopBar";
import { StepTitle } from "@/components/ui/StepTitle";
import {
  LEGAL_DOCUMENTS,
  LEGAL_UPDATED_AT,
  LegalDocumentId,
  LegalLanguage,
} from "@/constants/legal";
import i18n, { t } from "@/lib/i18n";

export default function LegalScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  // Versión en el idioma de la app; la española es la que vale legalmente
  const language: LegalLanguage = i18n.language === "es" ? "es" : "en";
  const documents = LEGAL_DOCUMENTS[language];
  const document = documents[doc as LegalDocumentId] ?? documents.terminos;

  const goBack = () =>
    router.canGoBack() ? router.back() : router.replace("/");

  return (
    <View
      style={[styles.container, { backgroundColor: theme.colors.background }]}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + TOP_BAR_HEIGHT,
            paddingBottom: insets.bottom + 32,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <StepTitle
          main={document.main}
          accent={document.accent}
          subtitle={t("legal.updatedOn", { date: LEGAL_UPDATED_AT[language] })}
        />

        {document.sections.map((section) => (
          <View key={section.title} style={styles.section}>
            <Text
              accessibilityRole="header"
              style={[styles.sectionTitle, { color: theme.colors.onSurface }]}
            >
              {section.title}
            </Text>
            {section.paragraphs.map((paragraph, index) => (
              <Text
                key={index}
                selectable
                style={[
                  styles.paragraph,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                {paragraph}
              </Text>
            ))}
          </View>
        ))}
      </ScrollView>

      <FloatingTopBar onBack={goBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 24,
  },
  section: {
    marginTop: 24,
    gap: 8,
  },
  sectionTitle: {
    fontFamily: "Archivo-Bold",
    fontSize: 17,
    lineHeight: 23,
  },
  paragraph: {
    fontFamily: "Archivo-Regular",
    fontSize: 15,
    lineHeight: 22,
  },
});
