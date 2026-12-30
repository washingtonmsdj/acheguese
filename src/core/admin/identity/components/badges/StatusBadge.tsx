/**
 * StatusBadge Component
 * 
 * Badge para exibir status do perfil (público/privado, ativo/inativo, verificado/suspenso)
 */

import { Badge } from "@/shared/components/ui/badge";
import type { StatusBadgeProps } from "../../sections/types";

export function StatusBadge({ profile }: StatusBadgeProps) {
  return (
    <div className="flex flex-wrap gap-2">
      {profile.isPublic === true ? (
        <Badge className="bg-info text-info-foreground hover:bg-info">Publico</Badge>
      ) : profile.isPublic === false ? (
        <Badge variant="outline">Privado</Badge>
      ) : (
        <Badge variant="outline">Visibilidade desconhecida</Badge>
      )}
      {profile.isSuspended === true ? (
        <Badge variant="destructive">Suspenso</Badge>
      ) : profile.isActive === false ? (
        <Badge variant="secondary">Inativo</Badge>
      ) : profile.isActive === true && profile.isVerified === true ? (
        <Badge className="bg-success text-success-foreground hover:bg-success">Verificado</Badge>
      ) : profile.isActive === true ? (
        <Badge variant="outline">Ativo</Badge>
      ) : (
        <Badge variant="outline">Estado desconhecido</Badge>
      )}
    </div>
  );
}
