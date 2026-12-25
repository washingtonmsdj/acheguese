import { RIDE_MODE } from "@/core/mobility/constants";

/**
 * Particao das corridas ativas do motorista por modo (fail-closed).
 *
 * O read model (RideRequestContractMapper.normalizeRideMode) ja
 * transforma ride_mode fora do contrato ("ride"/"motoboy") em null,
 * justamente para o modo nao provado nao casar com fluxo nenhum.
 * Mas o useMotoristaPage repartia por complemento: entrega era
 * `ride_mode === "motoboy"` e corrida de passageiro era
 * `ride_mode !== "motoboy"` — o null do mapper (e qualquer string
 * suja) caia na lista de passageiro e ganhava as acoes de embarque
 * (deslocamento, confirmacao com PIN) sem modo provado.
 *
 * Regra: so o literal exato entra em cada lista; modo ausente ou
 * desconhecido nao entra em nenhuma (segue em acceptedByMe para
 * contagem/visibilidade, sem acao de passageiro nem de motoboy).
 * As capabilities continuam gateando cada lista como antes.
 */
export interface DriverActiveRidePartition<T> {
  activeRides: T[];
  activeDeliveries: T[];
}

export function partitionActiveDriverRides<
  T extends { ride_mode?: string | null },
>(
  acceptedByMe: readonly T[],
  capabilities: {
    canAcceptRideOffers: boolean;
    canAcceptDeliveryOffers: boolean;
  },
): DriverActiveRidePartition<T> {
  return {
    activeRides: capabilities.canAcceptRideOffers
      ? acceptedByMe.filter((ride) => ride.ride_mode === RIDE_MODE.RIDE)
      : [],
    activeDeliveries: capabilities.canAcceptDeliveryOffers
      ? acceptedByMe.filter((ride) => ride.ride_mode === RIDE_MODE.MOTOBOY)
      : [],
  };
}
