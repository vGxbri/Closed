/**
 * Reportar y bloquear
 * Hoja para elegir el motivo de un reporte y diálogo para bloquear a un usuario.
 * La pantalla que lo usa pinta `moderationElement` y llama a `openReport` o `confirmBlock`.
 */

import React, { useCallback, useState } from "react";
import { StyleSheet } from "react-native";
import { Text, useTheme } from "react-native-paper";

import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { OptionsMenu } from "@/components/ui/OptionsMenu";
import { useSnackbar } from "@/components/ui/SnackbarContext";
import { useBlockedUsers } from "@/hooks/useBlockedUsers";
import {
  moderationService,
  REPORT_REASONS,
  ReportContentType,
  ReportReason,
} from "@/services/moderation.service";

export interface ReportTarget {
  contentType: ReportContentType;
  contentId?: string;
  userId: string;
  userName: string;
  groupId: string;
}

const REPORT_TITLES: Record<ReportContentType, string> = {
  message: "Reportar mensaje",
  gallery_image: "Reportar foto",
  user: "Reportar usuario",
};

export function useModeration(blurTarget?: React.RefObject<any>) {
  const theme = useTheme();
  const { showSnackbar } = useSnackbar();
  const { blockedIds, block } = useBlockedUsers();

  // El objetivo se conserva mientras la hoja se cierra, para que no se vacíe a media animación
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [reportVisible, setReportVisible] = useState(false);
  const [blockTarget, setBlockTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const openReport = useCallback((target: ReportTarget) => {
    setReportTarget(target);
    setReportVisible(true);
  }, []);

  const confirmBlock = useCallback((userId: string, userName: string) => {
    setBlockTarget({ id: userId, name: userName });
  }, []);

  const submitReport = async (target: ReportTarget, reason: ReportReason) => {
    try {
      await moderationService.report({
        contentType: target.contentType,
        contentId: target.contentId,
        reportedUserId: target.userId,
        groupId: target.groupId,
        reason,
      });
      showSnackbar("Gracias por avisar. Lo revisaremos en 24 horas", "success");
    } catch {
      showSnackbar("No se pudo enviar el reporte", "error");
    }
  };

  const handleBlock = async () => {
    if (!blockTarget) return;
    const { id, name } = blockTarget;
    try {
      await block(id);
      showSnackbar(`Has bloqueado a ${name}`, "success");
    } catch {
      showSnackbar("No se pudo bloquear al usuario", "error");
    }
  };

  const moderationElement = (
    <>
      <OptionsMenu
        visible={reportVisible}
        title={reportTarget ? REPORT_TITLES[reportTarget.contentType] : ""}
        header={
          <Text
            style={[
              styles.reportNote,
              { color: theme.colors.onSurfaceVariant },
            ]}
          >
            ¿Por qué lo reportas? Lo revisaremos en menos de 24 horas y{" "}
            {reportTarget?.userName ?? "la otra persona"} no sabrá que has sido
            tú.
          </Text>
        }
        options={REPORT_REASONS.map((reason) => ({
          label: reason.label,
          action: () => {
            if (reportTarget) submitReport(reportTarget, reason.value);
          },
        }))}
        onDismiss={() => setReportVisible(false)}
        blurTarget={blurTarget}
      />

      <ConfirmDialog
        visible={!!blockTarget}
        title={`¿Bloquear a ${blockTarget?.name ?? ""}?`}
        message="Dejarás de ver sus mensajes y sus fotos en todos los grupos, y no se le avisará. Puedes desbloquearle desde «Usuarios bloqueados», en el menú de Tus grupos."
        type="error"
        confirmText="Bloquear"
        cancelText="Cancelar"
        onConfirm={handleBlock}
        onCancel={() => setBlockTarget(null)}
        blurTargetRef={blurTarget}
      />
    </>
  );

  return {
    openReport,
    confirmBlock,
    blockedIds,
    moderationElement,
  };
}

const styles = StyleSheet.create({
  reportNote: {
    fontFamily: "Archivo-Regular",
    fontSize: 14,
    lineHeight: 20,
    paddingHorizontal: 6,
    marginTop: -6,
    marginBottom: 14,
  },
});
