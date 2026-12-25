import { toCanonicalRideState } from "./RideLifecycleStatus";
import { RIDE_STATE, type RideState } from "./RideStateMachine";

export type RideRibbonKind = "corrida" | "entrega";

/**
 * A fita tem três nós. `step` diz quantos já foram alcançados e `moving` se
 * o pedido está entre um nó e o seguinte.
 */
export interface RideRibbonPosition {
  step: 0 | 1 | 2 | 3;
  moving: boolean;
}

export const RIDE_RIBBON_LABELS: Readonly<
  Record<RideRibbonKind, readonly [string, string, string]>
> = {
  corrida: ["Pedido", "Embarque", "Chegada"],
  entrega: ["Pedido", "Coleta", "Entrega"],
};

const POSITION_BY_STATE: Readonly<
  Partial<Record<RideState, RideRibbonPosition>>
> = {
  [RIDE_STATE.REQUESTED]: { step: 1, moving: false },
  [RIDE_STATE.SEARCHING_DRIVER]: { step: 1, moving: false },
  // Oferta enviada ainda não é aceite: a fita não anda.
  [RIDE_STATE.DRIVER_ASSIGNED]: { step: 1, moving: false },
  [RIDE_STATE.DRIVER_ACCEPTED]: { step: 1, moving: true },
  [RIDE_STATE.DRIVER_ARRIVING]: { step: 1, moving: true },
  [RIDE_STATE.PASSENGER_BOARDED]: { step: 2, moving: false },
  [RIDE_STATE.PICKUP_CONFIRMED]: { step: 2, moving: false },
  [RIDE_STATE.IN_PROGRESS]: { step: 2, moving: true },
  [RIDE_STATE.IN_DELIVERY]: { step: 2, moving: true },
  [RIDE_STATE.DELIVERED]: { step: 3, moving: false },
  [RIDE_STATE.COMPLETED]: { step: 3, moving: false },
};

/**
 * Cancelada, expirada, falha ou estado desconhecido devolvem null: a fita
 * some em vez de sugerir um avanço que não aconteceu.
 */
export function resolveRideRibbonPosition(
  rawStatus: string | null | undefined,
): RideRibbonPosition | null {
  const state = toCanonicalRideState(rawStatus);
  return state ? (POSITION_BY_STATE[state] ?? null) : null;
}
