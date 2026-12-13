/**
 * ResidenceStatusBadge Component
 * 
 * Badge para exibir status de residência canônica
 */

import { Badge } from "@/shared/components/ui/badge";
import type { ResidenceStatusBadgeProps } from "../../sections/types";

export function ResidenceStatusBadge({ residence }: ResidenceStatusBadgeProps) {
  if (!residence) {
    return <Badge variant="outline">Sem residencia canonica</Badge>;
  }

  if (residence.status === "verified") {
    return <Badge className="bg-success text-success-foreground hover:bg-success">Verificada</Badge>;
  }

  if (residence.status === "pending_verification") {
    return <Badge className="bg-warning text-warning-foreground hover:bg-warning">Verificacao pendente</Badge>;
  }

  return <Badge variant="secondary">Nao verificada</Badge>;
}
