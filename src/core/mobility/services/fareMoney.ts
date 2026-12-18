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
/**
 * Centavos inteiros do valor, ou null. É a forma canônica interna:
 * somar em float e arredondar no fim acumula erro e, acima de
 * 2^53 centavos, o float nem representa o centavo — valor assim é
 * corrupção, não dinheiro, e vira ausência como o resto do inválido.
 */
export function parseFareMoneyCents(value: unknown): number | null {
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
  const cents = Math.round(amount * 100);
  if (Math.abs(amount * 100 - cents) > 1e-6) return null;
  if (!Number.isSafeInteger(cents)) return null;
  return cents + 0; // -0 vira 0
}

export function parseFareMoney(value: unknown): number | null {
  const cents = parseFareMoneyCents(value);
  // "-R$ 0,00" não é preço: -0 já normalizou nos centavos.
  return cents === null ? null : cents / 100;
}

/**
 * Valor de exibição: final, depois legado, depois sugerido.
 * Ausência continua null — quem exibe mostra "sem valor", nunca
 * R$ 0,00 fingido (zero válido continua zero).
 */
export function resolveFareAmountOrNull(
  finalPrice: unknown,
  actualFare: unknown,
  suggestedPrice?: unknown,
): number | null {
  return (
    parseFareMoney(finalPrice) ??
    parseFareMoney(actualFare) ??
    parseFareMoney(suggestedPrice)
  );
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
  // Soma em centavos inteiros: float só volta na divisão final.
  const totalCents = rows.reduce(
    (sum, row) =>
      sum +
      (parseFareMoneyCents(row.final_price) ??
        parseFareMoneyCents(row.actual_fare) ??
        0),
    0,
  );
  return totalCents / 100;
}

/**
 * Forma da linha de pagamento de corrida concluída (onda47).
 *
 * `getCompletedRidePaymentsByDriver` devolve `unknown[]` de propósito —
 * a projeção de 3 campos (`created_at`, `actual_fare`, `final_price`)
 * não é contrato provado — mas `DriverService` adotava o payload com
 * cast integral (`as DbRideData[]`) nos dois consumidores: o total de
 * ganhos e o gráfico semanal. O dinheiro já era julgado aqui, mas a
 * forma não: uma linha nula/não-objeto derrubava a soma e o gráfico
 * com TypeError, e um `created_at` numérico/booleano nascia semana
 * (epoch) no gráfico em vez de ausência. A linha só nasce como
 * registro; `created_at` só nasce string que parseia como data (senão
 * null — a linha ainda conta no total, só não inventa semana); os
 * fares nascem já julgados por `parseFareMoney`; campo fora da
 * projeção não nasce. Payload que não é array vira lista vazia.
 */
export interface CompletedRidePaymentRow {
  created_at: string | null;
  final_price: number | null;
  actual_fare: number | null;
}

export function resolveCompletedRidePaymentRows(
  data: unknown,
): CompletedRidePaymentRow[] {
  if (!Array.isArray(data)) return [];

  const rows: CompletedRidePaymentRow[] = [];
  for (const value of data) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      continue;
    }
    const row = value as Record<string, unknown>;
    const createdAt =
      typeof row.created_at === "string" &&
      row.created_at.length > 0 &&
      !Number.isNaN(Date.parse(row.created_at))
        ? row.created_at
        : null;
    rows.push({
      created_at: createdAt,
      final_price: parseFareMoney(row.final_price),
      actual_fare: parseFareMoney(row.actual_fare),
    });
  }
  return rows;
}
