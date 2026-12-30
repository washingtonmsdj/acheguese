import {
  ISSUE_PRIORITY_LABELS,
  ISSUE_STATUS_LABELS,
} from "@/core/community-issues/config/issueConfig";
import type {
  IssuePriority,
  IssueStatus,
} from "@/core/community-issues/domain/types";
import { getRecordValue } from "@/shared/utils/recordLookup";

export type IssueBadgeVariant = "default" | "secondary" | "destructive" | "outline";

export interface ResolvedIssueBadge {
  variant: IssueBadgeVariant;
  label: string;
  known: boolean;
}

const STATUS_VARIANTS: Record<IssueStatus, IssueBadgeVariant> = {
  aberto: "default",
  em_analise: "secondary",
  em_andamento: "outline",
  resolvido: "default",
  rejeitado: "destructive",
};

const PRIORITY_VARIANTS: Record<IssuePriority, IssueBadgeVariant> = {
  baixa: "outline",
  media: "secondary",
  alta: "default",
  urgente: "destructive",
};

/**
 * O serviço admin faz cast da linha lida (`row.status as IssueStatus`), então
 * o valor em runtime pode estar fora do contrato. Fora do contrato é dito
 * como desconhecido — nunca exibido como "Aberto"/"Média".
 */
function resolveBadge(
  value: unknown,
  labels: Readonly<Record<string, string>>,
  variants: Readonly<Record<string, IssueBadgeVariant>>,
  unknownLabel: string,
): ResolvedIssueBadge {
  const raw = typeof value === "string" ? value : "";
  const label = raw ? getRecordValue(labels, raw) : undefined;
  const variant = raw ? getRecordValue(variants, raw) : undefined;
  if (label !== undefined && variant !== undefined) {
    return { variant, label, known: true };
  }
  const shown = raw.trim();
  return {
    variant: "outline",
    label: shown ? `${unknownLabel}: ${shown}` : unknownLabel,
    known: false,
  };
}

export function resolveIssueStatusBadge(status: unknown): ResolvedIssueBadge {
  return resolveBadge(
    status,
    ISSUE_STATUS_LABELS,
    STATUS_VARIANTS,
    "Status desconhecido",
  );
}

export function resolveIssuePriorityBadge(priority: unknown): ResolvedIssueBadge {
  return resolveBadge(
    priority,
    ISSUE_PRIORITY_LABELS,
    PRIORITY_VARIANTS,
    "Prioridade desconhecida",
  );
}
