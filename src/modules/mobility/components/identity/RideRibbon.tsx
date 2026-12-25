import {
  resolveRideRibbonPosition,
  RIDE_RIBBON_LABELS,
  type RideRibbonKind,
} from "@/core/mobility/core/RideRibbonPolicy";
import { cn } from "@/shared/utils/cn";
import "./mobilityIdentity.css";

interface RideRibbonProps {
  status: string | null | undefined;
  kind: RideRibbonKind;
  className?: string;
}

/** Andamento do pedido em três nós. Só reflete o estado vindo do servidor. */
export function RideRibbon({ status, kind, className }: RideRibbonProps) {
  const position = resolveRideRibbonPosition(status);
  if (!position) return null;

  return (
    <ol
      className={cn("mobility-ribbon", className)}
      aria-label={kind === "entrega" ? "Andamento da entrega" : "Andamento da corrida"}
    >
      {RIDE_RIBBON_LABELS[kind].map((label, index) => {
        const knot = index + 1;
        const current = position.step === knot && position.step < 3;
        return (
          <li
            key={label}
            className="mobility-ribbon__knot"
            data-reached={position.step >= knot}
            data-current={current && !position.moving}
            data-moving={position.moving && position.step + 1 === knot}
            aria-current={position.step === knot ? "step" : undefined}
          >
            <span className="mobility-ribbon__dot" aria-hidden="true" />
            <span>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
