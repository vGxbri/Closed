/**
 * Formulario de premio
 * Bloques agrupados compartidos por crear y editar premio: nombre e icono, tipo de voto,
 * nominados y opciones de votación.
 */

import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useRef } from "react";
import {
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  type TextInputInstance,
  View,
} from "react-native";
import SquircleView from "react-native-fast-squircle";
import { Text, useTheme } from "react-native-paper";
import Animated, { FadeInDown } from "react-native-reanimated";

import { AwardRowSeparator, AwardSection } from "@/components/award/AwardRows";
import { getAvatarSeed, UserAvatar } from "@/components/ui/UserAvatar";
import { useWidgetTone } from "@/components/widgets/visuals";
import {
  awardIconOptions,
  getIconComponent,
  IconName,
} from "@/constants/icons";
import { getMemberAvatarUrl, getMemberDisplayName } from "@/lib/memberProfile";
import { GroupMemberView, VoteType } from "@/types/database";
import { t } from "@/lib/i18n";

// Separador de las filas con icono suelto: margen + icono + hueco
const ICON_ROW_INSET = 16 + 22 + 14;

export const voteTypeOptions = (): {
  value: VoteType;
  label: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] => [
  {
    value: "person",
    label: t("award.voteTypes.person.label"),
    description: t("award.voteTypes.person.description"),
    icon: "people-outline",
  },
  {
    value: "photo",
    label: t("award.voteTypes.photo.label"),
    description: t("award.voteTypes.photo.description"),
    icon: "image-outline",
  },
  {
    value: "video",
    label: t("award.voteTypes.video.label"),
    description: t("award.voteTypes.video.description"),
    icon: "videocam-outline",
  },
  {
    value: "audio",
    label: t("award.voteTypes.audio.label"),
    description: t("award.voteTypes.audio.description"),
    icon: "musical-notes-outline",
  },
  {
    value: "text",
    label: t("award.voteTypes.text.label"),
    description: t("award.voteTypes.text.description"),
    icon: "document-text-outline",
  },
];

interface IdentityFieldsProps {
  icon: IconName;
  name: string;
  onChangeName: (value: string) => void;
  description: string;
  onChangeDescription: (value: string) => void;
  autoFocus?: boolean;
}

// Nombre y descripción en un bloque, con el icono elegido delante del nombre
export function AwardIdentityFields({
  icon,
  name,
  onChangeName,
  description,
  onChangeDescription,
  autoFocus,
}: IdentityFieldsProps) {
  const theme = useTheme();
  const amber = useWidgetTone("amber");
  const descriptionRef = useRef<TextInputInstance>(null);

  return (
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
        <View style={styles.nameRow}>
          <SquircleView
            style={[styles.nameIcon, { backgroundColor: `${amber.accent}1F` }]}
            cornerSmoothing={1}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {getIconComponent(icon, 22, amber.text)}
          </SquircleView>
          <TextInput
            accessibilityLabel={t("award.form.name")}
            placeholder={t("award.form.name")}
            placeholderTextColor={theme.colors.onSurfaceVariant}
            value={name}
            onChangeText={onChangeName}
            maxLength={40}
            autoFocus={autoFocus}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => descriptionRef.current?.focus()}
            selectionColor={theme.colors.primary}
            style={[styles.nameInput, { color: theme.colors.onSurface }]}
          />
        </View>
        <AwardRowSeparator inset={16} />
        <TextInput
          ref={descriptionRef}
          accessibilityLabel={t("award.form.descriptionLabel")}
          placeholder={t("award.form.descriptionPlaceholder")}
          placeholderTextColor={theme.colors.onSurfaceVariant}
          value={description}
          onChangeText={onChangeDescription}
          maxLength={200}
          multiline
          selectionColor={theme.colors.primary}
          style={[styles.descriptionInput, { color: theme.colors.onSurface }]}
        />
      </SquircleView>
    </Animated.View>
  );
}

interface IconPickerProps {
  value: IconName;
  onChange: (icon: IconName) => void;
}

// Rejilla de iconos: el elegido, en una ficha ámbar como en la lista de premios
export function AwardIconPicker({ value, onChange }: IconPickerProps) {
  const theme = useTheme();
  const amber = useWidgetTone("amber");
  const neutral = theme.dark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)";

  return (
    <AwardSection title={t("award.form.icon")} delay={80}>
      <View style={styles.iconGrid} accessibilityRole="radiogroup">
        {awardIconOptions.map((iconName) => {
          const selected = value === iconName;
          return (
            <View key={iconName} style={styles.iconSlot}>
              <Pressable
                onPress={() => {
                  if (selected) return;
                  Haptics.selectionAsync();
                  onChange(iconName);
                }}
                accessibilityRole="radio"
                accessibilityLabel={t("award.form.iconLabel", {
                  name: iconName,
                })}
                accessibilityState={{ checked: selected }}
                style={({ pressed }) => ({
                  transform: [{ scale: pressed ? 0.94 : 1 }],
                })}
              >
                <SquircleView
                  style={[
                    styles.iconChip,
                    {
                      backgroundColor: selected ? `${amber.accent}1F` : neutral,
                      borderColor: selected ? amber.accent : "transparent",
                    },
                  ]}
                  cornerSmoothing={1}
                >
                  {getIconComponent(
                    iconName,
                    24,
                    selected ? amber.text : theme.colors.onSurfaceVariant,
                  )}
                </SquircleView>
              </Pressable>
            </View>
          );
        })}
      </View>
    </AwardSection>
  );
}

interface VoteTypePickerProps {
  value: VoteType;
  onChange: (type: VoteType) => void;
}

// Lista de una sola elección, con la marca a la derecha como en Ajustes de iOS
export function VoteTypePicker({ value, onChange }: VoteTypePickerProps) {
  const theme = useTheme();

  return (
    <AwardSection
      title={t("award.form.voteType")}
      footer={t(`award.voteTypes.${value}.footer`)}
      delay={120}
    >
      {voteTypeOptions().map((option, index) => {
        const selected = value === option.value;
        return (
          <React.Fragment key={option.value}>
            {index > 0 && <AwardRowSeparator inset={ICON_ROW_INSET} />}
            <Pressable
              onPress={() => {
                if (selected) return;
                Haptics.selectionAsync();
                onChange(option.value);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={`${option.label}. ${option.description}`}
              style={({ pressed }) => [
                styles.row,
                { opacity: pressed ? 0.55 : 1 },
              ]}
            >
              <Ionicons
                name={option.icon}
                size={22}
                color={
                  selected
                    ? theme.colors.primary
                    : theme.colors.onSurfaceVariant
                }
              />
              <View style={styles.rowText}>
                <Text
                  style={[styles.rowTitle, { color: theme.colors.onSurface }]}
                >
                  {option.label}
                </Text>
                <Text
                  style={[
                    styles.rowDescription,
                    { color: theme.colors.onSurfaceVariant },
                  ]}
                >
                  {option.description}
                </Text>
              </View>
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
    </AwardSection>
  );
}

/** Tipo de voto ya fijado, para editar: se muestra pero no se cambia. */
export function VoteTypeSummary({ value }: { value: VoteType }) {
  const theme = useTheme();
  const options = voteTypeOptions();
  const option = options.find((o) => o.value === value) ?? options[0];

  return (
    <AwardSection
      title={t("award.form.voteType")}
      footer={t("award.form.voteTypeLocked")}
      delay={120}
    >
      <View style={styles.row} accessible>
        <Ionicons
          name={option.icon}
          size={22}
          color={theme.colors.onSurfaceVariant}
        />
        <View style={styles.rowText}>
          <Text style={[styles.rowTitle, { color: theme.colors.onSurface }]}>
            {option.label}
          </Text>
          <Text
            style={[
              styles.rowDescription,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            {option.description}
          </Text>
        </View>
      </View>
    </AwardSection>
  );
}

interface NomineePickerProps {
  members: GroupMemberView[];
  selected: string[];
  currentUserId?: string;
  onToggle: (userId: string) => void;
}

// Miembros que se pueden nominar, con la marca de selección de crear gasto
export function NomineePicker({
  members,
  selected,
  currentUserId,
  onToggle,
}: NomineePickerProps) {
  const theme = useTheme();

  return (
    <AwardSection
      title={t("award.nominees")}
      aside={t("award.form.selectedOf", {
        count: selected.length,
        total: members.length,
      })}
      footer={
        selected.length < 2
          ? t("award.form.chooseTwo")
          : t("award.form.canChangeNominees")
      }
      delay={160}
    >
      {members.map((member, index) => {
        const isSelected = selected.includes(member.user_id);
        const label =
          member.user_id === currentUserId
            ? t("award.form.memberYou", { name: getMemberDisplayName(member) })
            : getMemberDisplayName(member);
        return (
          <React.Fragment key={member.user_id}>
            {index > 0 && <AwardRowSeparator />}
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                onToggle(member.user_id);
              }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isSelected }}
              accessibilityLabel={label}
              style={({ pressed }) => [
                styles.memberRow,
                { opacity: pressed ? 0.55 : 1 },
              ]}
            >
              <UserAvatar
                uri={getMemberAvatarUrl(member)}
                name={getMemberDisplayName(member)}
                seed={getAvatarSeed(member.user_id, member.group_id)}
                size={36}
              />
              <Text
                style={[
                  styles.rowTitle,
                  styles.rowText,
                  { color: theme.colors.onSurface },
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
              <Ionicons
                name={isSelected ? "checkmark-circle" : "ellipse-outline"}
                size={24}
                color={isSelected ? theme.colors.primary : theme.colors.outline}
              />
            </Pressable>
          </React.Fragment>
        );
      })}
    </AwardSection>
  );
}

interface ToggleRowProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  value: boolean;
  onToggle: (value: boolean) => void;
}

function ToggleRow({
  icon,
  title,
  description,
  value,
  onToggle,
}: ToggleRowProps) {
  const theme = useTheme();

  return (
    <View style={styles.row}>
      <Ionicons
        name={icon}
        size={22}
        color={value ? theme.colors.primary : theme.colors.onSurfaceVariant}
      />
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: theme.colors.onSurface }]}>
          {title}
        </Text>
        <Text
          style={[
            styles.rowDescription,
            { color: theme.colors.onSurfaceVariant },
          ]}
        >
          {description}
        </Text>
      </View>
      {/* Interruptor del sistema: en iOS 26 ya es de cristal */}
      <Switch
        value={value}
        onValueChange={onToggle}
        trackColor={{ true: theme.colors.primary }}
        accessibilityLabel={title}
        accessibilityHint={description}
      />
    </View>
  );
}

interface VotingOptionsProps {
  voteType: VoteType;
  allowVoteChange: boolean;
  onAllowVoteChange: (value: boolean) => void;
  nomineesCanVote: boolean;
  onNomineesCanVote: (value: boolean) => void;
  allowSelfVote: boolean;
  onAllowSelfVote: (value: boolean) => void;
  delay?: number;
}

// Opciones de la votación con interruptores, como los permisos en Ajustes del grupo
export function VotingOptions({
  voteType,
  allowVoteChange,
  onAllowVoteChange,
  nomineesCanVote,
  onNomineesCanVote,
  allowSelfVote,
  onAllowSelfVote,
  delay = 200,
}: VotingOptionsProps) {
  const isPerson = voteType === "person";

  return (
    <AwardSection title={t("award.form.voting")} delay={delay}>
      <ToggleRow
        icon="sync-outline"
        title={t("award.form.changeVote")}
        description={t("award.form.changeVoteDescription")}
        value={allowVoteChange}
        onToggle={onAllowVoteChange}
      />
      {isPerson && (
        <>
          <AwardRowSeparator inset={ICON_ROW_INSET} />
          <ToggleRow
            icon="hand-right-outline"
            title={t("award.form.nomineesVote")}
            description={t("award.form.nomineesVoteDescription")}
            value={nomineesCanVote}
            onToggle={(value) => {
              onNomineesCanVote(value);
              if (!value) onAllowSelfVote(false);
            }}
          />
          {nomineesCanVote && (
            <>
              <AwardRowSeparator inset={ICON_ROW_INSET} />
              <ToggleRow
                icon="person-outline"
                title={t("award.form.selfVote")}
                description={t("award.form.selfVoteDescription")}
                value={allowSelfVote}
                onToggle={onAllowSelfVote}
              />
            </>
          )}
        </>
      )}
    </AwardSection>
  );
}

// Esqueleto de carga: título y dos bloques, como en Ajustes del grupo
export function AwardFormSkeleton({ top }: { top: number }) {
  const theme = useTheme();
  const block = theme.colors.surfaceVariant;

  return (
    <View style={[styles.skeleton, { paddingTop: top + 24 }]}>
      <View style={[styles.skeletonTitle, { backgroundColor: block }]} />
      <View style={[styles.skeletonFields, { backgroundColor: block }]} />
      <View style={[styles.skeletonGroup, { backgroundColor: block }]} />
      <View style={[styles.skeletonGroup, { backgroundColor: block }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: 12,
  },
  nameIcon: {
    width: 44,
    height: 44,
    borderRadius: 15,
    justifyContent: "center",
    alignItems: "center",
  },
  nameInput: {
    flex: 1,
    fontFamily: "Archivo-SemiBold",
    fontSize: 18,
    paddingRight: 16,
    paddingVertical: 18,
  },
  descriptionInput: {
    fontFamily: "Archivo-Regular",
    fontSize: 16,
    lineHeight: 22,
    minHeight: 76,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    textAlignVertical: "top",
  },

  iconGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: 8,
    paddingVertical: 12,
    rowGap: 12,
  },
  iconSlot: {
    width: "25%",
    alignItems: "center",
  },
  iconChip: {
    width: 56,
    height: 56,
    borderRadius: 19,
    borderWidth: 1.5,
    justifyContent: "center",
    alignItems: "center",
  },

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 60,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    fontFamily: "Archivo-SemiBold",
    fontSize: 16,
  },
  rowDescription: {
    fontFamily: "Archivo-Regular",
    fontSize: 13,
    lineHeight: 17,
    marginTop: 2,
  },

  skeleton: {
    paddingHorizontal: 24,
  },
  skeletonTitle: {
    width: 200,
    height: 44,
    borderRadius: 10,
    marginBottom: 24,
  },
  skeletonFields: {
    height: 130,
    borderRadius: 22,
  },
  skeletonGroup: {
    height: 160,
    borderRadius: 22,
    marginTop: 28,
  },
});
