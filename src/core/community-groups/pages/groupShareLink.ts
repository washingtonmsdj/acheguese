import { toast } from "sonner";

/**
 * Compartilhamento do link do grupo (onda 326B).
 *
 * O fluxo anterior, inline no `GrupoDetailPage`, tratava o cancelamento do
 * share nativo (`AbortError`) como falha ("Não foi possível compartilhar"),
 * não caía para o clipboard quando o share falhava de verdade e, sem
 * clipboard, só avisava erro sem mostrar o link. Aqui:
 * - cancelar o share nativo é silencioso e não copia nada;
 * - falha real do share cai para o clipboard;
 * - sem share nem clipboard, o link é mostrado para cópia manual;
 * - sucesso só é afirmado quando share/cópia realmente aconteceu.
 */
export type GroupShareOutcome =
  | "shared"
  | "copied"
  | "cancelled"
  | "manual"
  | "failed";

export interface ShareGroupLinkInput {
  shareUrl: string;
  groupName?: string | null;
  /** Capability `share_link` do grupo; desligada, vai direto ao clipboard. */
  canShareLink: boolean;
}

export async function shareGroupLink({
  shareUrl,
  groupName,
  canShareLink,
}: ShareGroupLinkInput): Promise<GroupShareOutcome> {
  if (
    canShareLink &&
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function"
  ) {
    try {
      await navigator.share({
        title: `Grupo ${groupName || "Comunidade"}`,
        text: "Participe deste grupo na comunidade",
        url: shareUrl,
      });
      return "shared";
    } catch (error) {
      if ((error as Error)?.name === "AbortError") {
        return "cancelled";
      }
      // Falha real do share nativo: tenta o clipboard antes de desistir.
    }
  }

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.clipboard?.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Link do grupo copiado");
      return "copied";
    } catch {
      toast.error("Não foi possível compartilhar o link do grupo");
      return "failed";
    }
  }

  toast.info("Copie o link do grupo", {
    description: shareUrl,
    duration: 8000,
  });
  return "manual";
}
