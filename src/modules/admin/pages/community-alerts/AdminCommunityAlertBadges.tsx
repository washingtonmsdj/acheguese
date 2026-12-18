import { Badge, type BadgeProps } from "@/shared/components/ui/badge";
import {
  getAlertStatusLabel,
  type AlertStatus,
} from "@/core/community/alerts";
import { getRecordValue } from "@/shared/utils/recordLookup";

export function getAlertStatusBadge(status: AlertStatus) {
  const variants: Record<AlertStatus, BadgeProps["variant"]> = {
    ativo: "default",
    encerrado: "secondary",
    expirado: "outline",
    removido: "destructive",
  };
  // Status fora da lista canônica (cast de linha legada) nunca vira
  // "Ativo": fallback fail-closed é do helper SSOT, igual ao card.
  const known = getRecordValue(variants, status);
  const label = getAlertStatusLabel(status);
  return <Badge variant={known ?? variants.encerrado}>{label}</Badge>;
}
