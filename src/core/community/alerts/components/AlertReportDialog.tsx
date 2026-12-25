import { toast } from "sonner";

import {
  ReportReasonDialog,
  reportReasonOptionsFromLabels,
} from "@/core/moderation";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

import { ALERT_REPORT_REASON_LABELS } from "../config/alertConfig";
import type { AlertReportReason } from "../domain/types";
import { useAlertReport } from "../hooks/useAlertReport";

interface AlertReportDialogProps {
  alertId: string;
  open: boolean;
  onClose: () => void;
}

const ALERT_REPORT_REASON_OPTIONS = reportReasonOptionsFromLabels(
  ALERT_REPORT_REASON_LABELS,
);

export function AlertReportDialog({
  alertId,
  open,
  onClose,
}: AlertReportDialogProps) {
  const { mutateAsync: report } = useAlertReport();

  return (
    <ReportReasonDialog<AlertReportReason>
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      contentLabel="alerta"
      reasonOptions={ALERT_REPORT_REASON_OPTIONS}
      allowDetails={false}
      onSubmit={async (reason) => {
        // O ReportReasonDialog compartilhado engole o throw esperando
        // o feedback do domínio: cada desfecho avisa o usuário aqui.
        // Falha relança para o diálogo seguir aberto (retry possível);
        // já-denunciado fecha com aviso próprio, sem sucesso falso.
        try {
          const accepted = await report({ alert_id: alertId, reason });
          if (accepted) {
            toast.success("Denúncia enviada para moderação");
          } else {
            toast("Você já denunciou este alerta");
          }
        } catch (error) {
          toast.error(
            getFriendlyErrorMessage(error, "Erro ao enviar denúncia"),
          );
          throw error;
        }
      }}
    />
  );
}
