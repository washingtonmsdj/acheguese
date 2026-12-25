/**
 * Contenção client-only da notificação profissional (sem migration/Edge).
 *
 * Bloqueio de servidor declarado: o desenho ⭐A
 * (`notificacao-profissional-transacional`, pós-#660) move o produtor para
 * RPC transacional + outbox com idempotency_key. Sem migration, o cliente
 * não fecha replay entre sessões nem garante exatamente-uma-vez; aqui ele
 * só impede escrita/notificação em lead morto e replay na mesma sessão.
 */
import type { ProfessionalLeadStatus } from "../types";

/** Mensagem: lead cancelado/arquivado não conversa (completed pode). */
export function canMessageLead(status: ProfessionalLeadStatus): boolean {
  return status !== "cancelled" && status !== "archived";
}

/** Proposta: só lead ativo aguardando orçamento. */
export function canQuoteLead(status: ProfessionalLeadStatus): boolean {
  return status === "new" || status === "contacted" || status === "quoted";
}

export function professionalNotificationKey(
  action: "leadMessage" | "leadQuote",
  id: string,
): string {
  return `professional:${action}:${id}`;
}
