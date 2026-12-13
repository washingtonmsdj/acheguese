/**
 * PreferenceScopeBadge Component
 * 
 * Badge para exibir status de escopo de preferências
 */

import { Badge } from "@/shared/components/ui/badge";
import type { PreferenceScopeBadgeProps } from "../../sections/types";

export function PreferenceScopeBadge({ scope }: PreferenceScopeBadgeProps) {
  if (scope.status === "configured") {
    return <Badge className="bg-success text-success-foreground hover:bg-success">Configurado</Badge>;
  }

  if (scope.status === "partial") {
    return <Badge className="bg-warning text-warning-foreground hover:bg-warning">Parcial</Badge>;
  }

  return <Badge variant="destructive">Sem cobertura</Badge>;
}
