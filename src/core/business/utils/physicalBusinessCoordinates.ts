import type { Business } from "@/core/business/types";
import { parseCoordinates, type Coordinates } from "@/shared/geo/coordinates";

export type PhysicalBusinessCoordinates = Coordinates;

/**
 * Coordenadas físicas de uma empresa existem somente quando o Address
 * canônico possui um par real (SSOT `parseCoordinates`: finito, faixa
 * WGS84, nunca o sentinela 0,0).
 *
 * Nenhuma outra fonte substitui um endereço físico geocodificado.
 * Par inválido retorna `null` para o chamador usar o fallback honesto
 * (endereço textual ou referência do território rotulada) em vez de
 * mostrar minimapa/rota para um lugar impossível.
 */
export function getPhysicalBusinessCoordinates(
  business: Pick<Business, "address">,
): PhysicalBusinessCoordinates | null {
  return parseCoordinates(
    business.address?.latitude,
    business.address?.longitude,
  );
}
