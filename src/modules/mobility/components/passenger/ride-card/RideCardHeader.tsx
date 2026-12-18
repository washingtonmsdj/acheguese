import { Car, Package } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { cn } from "@/shared/utils/cn";
import { StatusBadge } from "@/core/mobility/components/StatusBadge";

interface RideCardHeaderProps {
  status: string;
  // null = tipo nao provado: sem selo, nunca "Viagem" por padrao.
  rideKind: "entrega" | "viagem" | null;
}

export const RideCardHeader = ({ status, rideKind }: RideCardHeaderProps) => {
  return (
    <div className="mb-4 flex items-center justify-between gap-2">
      <StatusBadge status={status} size="md" />
      {rideKind !== null ? (
        <Badge
          variant="outline"
          className={cn(
            "rounded-full px-2 text-[0.6rem]",
            rideKind === "entrega"
              ? "border-warning/30 bg-warning/10 text-warning"
              : "border-category-mobility/30 bg-category-mobility/10 text-category-mobility-text",
          )}
        >
          {rideKind === "entrega" ? (
            <Package className="mr-1 h-3 w-3" aria-hidden="true" />
          ) : (
            <Car className="mr-1 h-3 w-3" aria-hidden="true" />
          )}
          {rideKind === "entrega" ? "Entrega" : "Viagem"}
        </Badge>
      ) : null}
    </div>
  );
};
