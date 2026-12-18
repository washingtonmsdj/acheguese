import { AlertCircle, ArrowDown, ArrowUp, type LucideIcon } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import type { IssuePriority } from "@/core/community-issues/domain/types";
import { getRecordValue } from "@/shared/utils/recordLookup";
import {
  resolveIssuePriorityBadge,
  resolveIssueStatusBadge,
} from "./AdminCommunityIssueBadges.model";

const PRIORITY_ICONS: Record<IssuePriority, LucideIcon | null> = {
  baixa: ArrowDown,
  media: null,
  alta: ArrowUp,
  urgente: AlertCircle,
};

export function getStatusBadge(status: string) {
  const { variant, label } = resolveIssueStatusBadge(status);
  return <Badge variant={variant}>{label}</Badge>;
}

export function getPriorityBadge(priority: string) {
  const { variant, label, known } = resolveIssuePriorityBadge(priority);
  const Icon = known ? getRecordValue(PRIORITY_ICONS, priority) ?? null : null;
  return (
    <Badge variant={variant} className="flex items-center gap-1">
      {Icon && <Icon className="h-3 w-3" />}
      {label}
    </Badge>
  );
}
