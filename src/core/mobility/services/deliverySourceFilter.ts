import { RIDE_MODE, type SourceType } from "@/core/mobility/constants";
import type { RideRequest } from "@/core/mobility/types/types";

/**
 * Recorte da lista de entregas por origem (empresa/gastronomia/servico/
 * passageiro). A origem e parte do contrato do useDelivery/useMotoboy:
 * sem casar source_type, a lista da empresa misturava entregas de pedido
 * de gastronomia e entregas avulsas do mesmo usuario, e o tracking ativo
 * podia ser de outro contexto. Origem ausente/desconhecida nao casa
 * (fail-closed, normalizada no RideRequestContractMapper).
 */
export function isDeliveryRideOfSource(
  ride: Pick<RideRequest, "ride_mode" | "source_type" | "source_id">,
  sourceType: SourceType,
  sourceId?: string,
): boolean {
  if (ride.ride_mode !== RIDE_MODE.MOTOBOY) return false;
  if (ride.source_type !== sourceType) return false;
  if (sourceId && ride.source_id !== sourceId) return false;
  return true;
}
