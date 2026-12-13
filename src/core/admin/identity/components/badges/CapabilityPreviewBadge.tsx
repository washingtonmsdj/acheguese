import { Badge } from "@/shared/components/ui/badge";
import type { CapabilityPreviewBadgeProps } from "../../sections/types";

export function CapabilityPreviewBadge({
  capabilityPreview,
}: CapabilityPreviewBadgeProps) {
  if (!capabilityPreview) {
    return <Badge variant="outline">Sem previa</Badge>;
  }

  if (capabilityPreview.status === "active") {
    return <Badge className="bg-success text-success-foreground hover:bg-success">Ativo</Badge>;
  }

  if (capabilityPreview.status === "limited") {
    return <Badge className="bg-warning text-warning-foreground hover:bg-warning">Limitado</Badge>;
  }

  return <Badge variant="destructive">Bloqueado</Badge>;
}
