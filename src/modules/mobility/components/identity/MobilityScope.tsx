import type { HTMLAttributes } from "react";
import { cn } from "@/shared/utils/cn";
import "./mobilityIdentity.css";

export type MobilityScopeService = "carro" | "entrega";

/**
 * Atributos do escopo de cor. Diálogos são renderizados fora da árvore
 * (portal) e por isso precisam aplicar o escopo no próprio conteúdo.
 */
export function mobilityScopeProps(
  service: MobilityScopeService,
  className?: string,
) {
  return {
    className: cn("mobility-scope", className),
    "data-mobility-service": service,
  } as const;
}

interface MobilityScopeProps extends HTMLAttributes<HTMLDivElement> {
  service: MobilityScopeService;
}

export function MobilityScope({
  service,
  className,
  ...props
}: MobilityScopeProps) {
  return <div {...props} {...mobilityScopeProps(service, className)} />;
}
