/**
 * Stats Calculator
 *
 * Funções para cálculo de estatísticas de motoristas
 */

import type { DriverRequest, DriverStats, FilterStatus } from "../sections/types";
import { matchesNearbySearch } from "@/core/nearby/utils/nearbySearch";
import { isDriverPending, isDriverApproved, isDriverOnline } from "./driverHelpers";

/**
 * Soma de corridas só é fato se cada parcela for contagem provada
 * (inteiro >= 0). A linha do servidor não valida `total_rides` antes de
 * virar DriverRequest, então NaN/negativo/fracionário/string chegam aqui:
 * qualquer parcela fora do contrato torna o total desconhecido (null),
 * nunca um número exibido como se fosse medido.
 */
function sumProvenRides(drivers: readonly DriverRequest[]): number | null {
  let sum = 0;
  for (const driver of drivers) {
    const rides: unknown = driver.total_rides;
    if (typeof rides !== "number" || !Number.isInteger(rides) || rides < 0) {
      return null;
    }
    sum += rides;
  }
  return sum;
}

/**
 * Calcula estatísticas dos motoristas
 */
export function calculateDriverStats(drivers: readonly DriverRequest[]): DriverStats {
  return {
    total: drivers.length,
    pending: drivers.filter(isDriverPending).length,
    approved: drivers.filter(isDriverApproved).length,
    online: drivers.filter(isDriverOnline).length,
    totalRides: sumProvenRides(drivers),
  };
}

/**
 * Filtra motoristas por status e busca.
 * A lista recebida é sempre o conjunto administrativo completo; filtros são
 * somente de apresentação e não alteram as estatísticas globais.
 * Busca pelo SSOT `matchesNearbySearch`: sem acento, multi-termo AND entre
 * nome, placa, modelo, bairro e cidade exibidos; termo impesquisável não
 * casa nada (nunca lista tudo).
 */
export function filterDrivers(
  drivers: readonly DriverRequest[],
  filter: FilterStatus,
  search: string,
): DriverRequest[] {
  let filtered = [...drivers];

  if (filter === "pending") {
    filtered = filtered.filter(isDriverPending);
  } else if (filter === "approved") {
    filtered = filtered.filter(isDriverApproved);
  } else if (filter === "rejected") {
    filtered = filtered.filter((driver) => driver.verification_status === "rejected");
  }

  if (search.trim()) {
    filtered = filtered.filter((driver) =>
      matchesNearbySearch(
        [
          driver.name,
          driver.vehicle_plate ?? "",
          // Placa também sem pontuação: "abc1d23" acha "ABC-1D23".
          (driver.vehicle_plate ?? "").replace(/[^a-z0-9]/gi, ""),
          driver.vehicle_model ?? "",
          driver.neighborhood ?? "",
          driver.city ?? "",
        ].join(" "),
        search,
      ),
    );
  }

  return filtered;
}
