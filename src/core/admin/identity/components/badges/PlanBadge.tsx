/**
 * PlanBadge Component
 * 
 * Badge para exibir plano de assinatura
 */

import { Badge } from "@/shared/components/ui/badge";
import type { PlanBadgeProps } from "../../sections/types";

export function PlanBadge({ plan }: PlanBadgeProps) {
  const normalized = typeof plan === "string" ? plan.trim() : "";
  if (!normalized) {
    return <Badge variant="outline">Plano desconhecido</Badge>;
  }

  if (normalized === "premium" || normalized === "enterprise") {
    return <Badge className="bg-violet-600 hover:bg-violet-600">{normalized}</Badge>;
  }

  if (normalized === "basic") {
    return <Badge variant="secondary">basic</Badge>;
  }

  return <Badge variant="outline">{normalized}</Badge>;
}
