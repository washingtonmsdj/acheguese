/**
 * FamilyStatusBadge Component
 * 
 * Badge para exibir status de família
 */

import { Badge } from "@/shared/components/ui/badge";
import type { FamilyStatusBadgeProps } from "../../sections/types";

export function FamilyStatusBadge({ family }: FamilyStatusBadgeProps) {
  if (family.status === "available") {
    return <Badge className="bg-success text-success-foreground hover:bg-success">Coberto</Badge>;
  }

  if (family.status === "empty") {
    return <Badge variant="secondary">Sem vinculos</Badge>;
  }

  return <Badge className="bg-warning text-warning-foreground hover:bg-warning">Nao modelado localmente</Badge>;
}
