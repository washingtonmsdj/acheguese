import { Badge } from "@/shared/components/ui/badge";

export type ReadFilter = "all" | "read" | "unread";

export function formatNotificationType(type: string): string {
  return type
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function formatPercent(value: number, total: number): string {
  // Sem denominador medido (ou contagem inconsistente) nao existe percentual:
  // "0%" inventaria aderencia onde nada foi medido.
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(total) ||
    total <= 0 ||
    value < 0 ||
    value > total
  ) {
    return "N/A";
  }
  return `${Math.round((value / total) * 100)}%`;
}

export function getTypeCount(byType: Record<string, number> | undefined, type: string): number {
  if (!byType) return 0;
  const typeEntry = Object.entries(byType).find(([key]) => key === type);
  const count = typeEntry ? Number(typeEntry[1]) : 0;
  return Number.isFinite(count) && count > 0 ? count : 0;
}

export function getPriorityBadge(priority: string) {
  switch (priority) {
    case "urgent":
      return <Badge variant="destructive">Urgente</Badge>;
    case "high":
      return <Badge className="bg-orange-500 hover:bg-orange-500">Alta</Badge>;
    case "medium":
      return <Badge variant="secondary">Media</Badge>;
    default:
      return <Badge variant="outline">Baixa</Badge>;
  }
}

/**
 * Texto da mensagem da notificação para o painel: é conteúdo do registro,
 * não erro — exibir como gravado. Só vazio/ausente vira "Sem mensagem".
 * (Nunca passar por getFriendlyErrorMessage: ele descarta texto sem
 * acento/palavra-chave de erro e reescreve "timeout" etc. como falha.)
 */
export function getNotificationMessageText(
  message: string | null | undefined,
): string {
  return message?.trim() ? message : "Sem mensagem";
}
