/**
 * Dinheiro de corrida (fare) fail-closed — SSOT único de leitura.
 *
 * Antes (onda 11): cada mapper aceitava o valor cru do banco/broker.
 * `final_price`/`actual_fare`/`suggested_price` negativos, NaN ou com
 * mais de 2 casas passavam como verdade e corrompiam totais de ganhos
 * do motorista, histórico e analytics. Pior: DriverService somava
 * `actual_fare ?? final_price` enquanto ganhos/gráfico somavam
 * `final_price ?? actual_fare` — dois totais divergentes para as
 * mesmas corridas quando os dois campos existiam e diferiam.
 *
 * Regra: fare inválido vira `null` (nunca entra em soma nem exibição);
 * o valor realizado é `final_price` (preço fechado) com fallback para
 * `actual_fare` (legado), nessa ordem, em todo lugar.
 */
export function parseFareMoney(value: unknown): number | null {
  let amount: number;
  if (typeof value === "number") {
    amount = value;
  } else if (typeof value === "string" && /^(\d+\.\d{1,2}|\d+)$/.test(value.trim())) {
    // DECIMAL do Postgres pode chegar como string via PostgREST/broker.
    amount = Number(value.trim());
  } else {
    return null;
  }

  if (!Number.isFinite(amount) || amount < 0) return null;
  // Mais de 2 casas decimais não é dinheiro BRL válido.
  if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) return null;
  return Math.round(amount * 100) / 100;
}

export function resolveFareAmount(
  finalPrice: unknown,
  actualFare: unknown,
): number {
  return parseFareMoney(finalPrice) ?? parseFareMoney(actualFare) ?? 0;
}

export function sumFareAmounts(
  rows: ReadonlyArray<{ final_price?: unknown; actual_fare?: unknown }>,
): number {
  const total = rows.reduce(
    (sum, row) => sum + resolveFareAmount(row.final_price, row.actual_fare),
    0,
  );
  return Math.round(total * 100) / 100;
}
