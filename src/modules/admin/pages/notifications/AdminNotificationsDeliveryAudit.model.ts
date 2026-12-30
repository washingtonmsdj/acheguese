import { format } from "date-fns";
import { ptBR } from "@/shared/utils/dateLocale";

/**
 * Apresentacao honesta da auditoria de entrega de e-mail.
 *
 * Contrato de `email_logs.status` (EmailService): "sent" | "failed" |
 * "bounced". O servico de leitura usa "unknown" quando o status vem
 * ausente — isso nunca pode ser exibido como sucesso.
 */
export type DeliveryAuditStatusKind = "success" | "failure" | "unknown";

export interface DeliveryAuditStatusPresentation {
  kind: DeliveryAuditStatusKind;
  label: string;
}

export function deliveryAuditStatusPresentation(
  status: string | null | undefined,
): DeliveryAuditStatusPresentation {
  const normalized = (status ?? "").trim().toLowerCase();
  if (normalized === "sent" || normalized === "delivered") {
    return { kind: "success", label: normalized };
  }
  if (normalized === "failed" || normalized === "bounced") {
    return { kind: "failure", label: normalized };
  }
  if (!normalized || normalized === "unknown") {
    return { kind: "unknown", label: "status desconhecido" };
  }
  // Status fora do contrato: mostra o valor real, sem cor de sucesso/falha.
  return { kind: "unknown", label: normalized };
}

/** Data invalida e declarada, nunca derruba o painel nem vira data inventada. */
export function formatDeliveryAuditDate(
  createdAt: string | null | undefined,
): string {
  if (!createdAt?.trim()) return "—";
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return "Data inválida";
  return format(parsed, "dd/MM/yyyy HH:mm", { locale: ptBR });
}

export type DeliveryAuditView =
  | "error"
  | "error-with-data"
  | "loading"
  | "empty"
  | "data";

/**
 * Erro de atualizacao nao apaga a leitura ja confirmada; erro sem leitura
 * nunca vira "sem eventos" (erro != vazio).
 */
export function resolveDeliveryAuditView(input: {
  isError: boolean;
  isLoading: boolean;
  rowCount: number | undefined;
}): DeliveryAuditView {
  const hasData = (input.rowCount ?? 0) > 0;
  if (input.isError) return hasData ? "error-with-data" : "error";
  if (input.isLoading && input.rowCount === undefined) return "loading";
  if (!hasData) return "empty";
  return "data";
}
