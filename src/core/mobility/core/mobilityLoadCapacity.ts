/**
 * SSOT cliente carga x capacidade da Mobilidade (onda277).
 *
 * Antes, os limites viviam como literais duplicados e divergentes de
 * leitura: passageiros 1..4 no schema do formulario e em
 * MOBILITY_CONSTANTS.MAX_PASSENGERS, assentos 1..8 nos schemas de
 * leitura/criacao e no portao de criacao — e nenhuma validacao cruzava
 * a carga (passenger_count) com a capacidade (available_seats), entao
 * 4 passageiros cabiam num pedido de 1 assento. A leitura de assentos
 * ainda inventava 0 para linha ausente/erro.
 *
 * Este modulo e a unica fonte cliente desses limites (espelha o
 * contrato vigente: assentos 1..8 recusados fora disso pelo broker/RPC;
 * passageiros 1..4 do formulario). Nao cria status novo: capacidade
 * desconhecida/invalida e `null`, nunca 0 nem um estado inventado.
 * Modulo segue pausado; nada aqui ativa superficie alguma.
 */

export const MOBILITY_PASSENGER_COUNT_MIN = 1;
export const MOBILITY_PASSENGER_COUNT_MAX = 4;
export const MOBILITY_AVAILABLE_SEATS_MIN = 1;
export const MOBILITY_AVAILABLE_SEATS_MAX = 8;

function isIntegerInRange(
  value: unknown,
  min: number,
  max: number,
): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

export function isValidPassengerCount(value: unknown): value is number {
  return isIntegerInRange(
    value,
    MOBILITY_PASSENGER_COUNT_MIN,
    MOBILITY_PASSENGER_COUNT_MAX,
  );
}

export function isValidAvailableSeats(value: unknown): value is number {
  return isIntegerInRange(
    value,
    MOBILITY_AVAILABLE_SEATS_MIN,
    MOBILITY_AVAILABLE_SEATS_MAX,
  );
}

/**
 * Leitura fail-closed da capacidade: ausente, nao-inteiro, texto ou fora
 * de 1..8 vira `null` (desconhecido), nunca 0 inventado.
 */
export function parseAvailableSeats(value: unknown): number | null {
  return isValidAvailableSeats(value) ? value : null;
}

/**
 * Carga x capacidade: passageiros tem de caber nos assentos
 * disponiveis. Qualquer lado invalido/desconhecido bloqueia (PT),
 * antes de cotar/criar.
 */
export function assertPassengerLoadFitsCapacity(
  passengerCount: unknown,
  availableSeats: unknown,
): void {
  if (!isValidPassengerCount(passengerCount)) {
    throw new Error(
      `Número de passageiros deve ser um inteiro entre ${MOBILITY_PASSENGER_COUNT_MIN} e ${MOBILITY_PASSENGER_COUNT_MAX}.`,
    );
  }
  if (!isValidAvailableSeats(availableSeats)) {
    throw new Error(
      `Assentos disponíveis devem ser um número inteiro entre ${MOBILITY_AVAILABLE_SEATS_MIN} e ${MOBILITY_AVAILABLE_SEATS_MAX}.`,
    );
  }
  if (passengerCount > availableSeats) {
    throw new Error(
      "Número de passageiros excede os assentos disponíveis.",
    );
  }
}
