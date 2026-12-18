import { useSessionContext } from "@/core/session";
import { toast } from "sonner";

import { ReportReasonDialog } from "@/shared/components/moderation/ReportReasonDialog";
import {
  COMMUNITY_REPORT_REASON_OPTIONS,
  type CommunityReportReason,
} from "@/core/moderation/reportReasons";
import {
  communityReportService,
  type CommunityReportTargetType,
} from "@/core/moderation/services/CommunityReportService";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

interface CommunityReportContentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetId: string | null;
  targetType: CommunityReportTargetType;
}

const TARGET_LABELS: Record<CommunityReportTargetType, string> = {
  post: "publicacao",
  comment: "comentario",
  profile: "perfil",
  lost_found_post: "anuncio de achado ou perdido",
  lost_found_comment: "comentario de achado ou perdido",
  question: "pergunta",
  answer: "resposta",
};

export function CommunityReportContentDialog({
  open,
  onOpenChange,
  targetId,
  targetType,
}: CommunityReportContentDialogProps) {
  const { activeProfile } = useSessionContext();

  const handleSubmit = async (
    reason: CommunityReportReason,
    details?: string,
  ) => {
    if (!targetId || !activeProfile) {
      throw new Error("Perfil ativo obrigatorio para denunciar");
    }

    try {
      const { destination } = await communityReportService.report({
        targetType,
        targetId,
        reason,
        details,
      });
      // Feedback honesto: so post/comentario tem fila de revisao no
      // servidor; os demais alvos ficam registrados (triagem federada +
      // aba "Outros alvos"), sem promessa de revisao que nao existe.
      toast.success(
        destination === "moderation_queue"
          ? "Denuncia enviada para moderacao"
          : "Denuncia registrada. Este tipo de conteudo ainda nao tem fila de revisao; o registro fica visivel para a equipe.",
      );
    } catch (error) {
      toast.error(
        getFriendlyErrorMessage(error, "Erro ao enviar denuncia"),
      );
      throw error;
    }
  };

  return (
    <ReportReasonDialog
      open={open}
      onOpenChange={onOpenChange}
      contentLabel={TARGET_LABELS[targetType]}
      reasonOptions={COMMUNITY_REPORT_REASON_OPTIONS}
      onSubmit={handleSubmit}
    />
  );
}
