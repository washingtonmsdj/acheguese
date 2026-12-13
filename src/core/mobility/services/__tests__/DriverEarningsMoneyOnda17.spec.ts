import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import type { SupabaseBrokerClient } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { DriverEarningsReadService } from "../DriverEarningsReadService";
import { DriverRideHistoryReadService } from "../DriverRideHistoryReadService";
import { parseFareMoney } from "../fareMoney";

/**
 * Composição da onda 17 do motoboy na onda-pc-1 (frente motoboy-entregas).
 *
 * A lane provou o defeito: os mapeadores de leitura do motorista aceitavam
 * qualquer número finito (`nullableNumber` local), inclusive negativo —
 * `final_price` sujo virava desconto no total de ganhos e escondia um
 * `actual_fare` válido; no histórico, preço negativo ia pra tela.
 *
 * Na main atual a correção de produção JÁ existe por outro SSOT: os dois
 * serviços usam `parseFareMoney`/`sumFareAmounts` de `fareMoney.ts`
 * (pagamentos/mappers, integrado em 45ee7ed), cujo contrato é o da onda 17
 * e mais estrito (rejeita >2 casas; normaliza DECIMAL string do PostgREST).
 * O `driverMoney.ts` da lane NÃO foi criado: seria um segundo SSOT de
 * dinheiro de leitura — divergência registrada, main vence.
 *
 * Esta spec trava o contrato comportamental da onda 17 no nível dos
 * serviços, contra a implementação vigente da main.
 */

const here = dirname(fileURLToPath(import.meta.url));
const earningsSource = readFileSync(
  join(here, "..", "DriverEarningsReadService.ts"),
  "utf8",
);
const historySource = readFileSync(
  join(here, "..", "DriverRideHistoryReadService.ts"),
  "utf8",
);

function brokerClient(payload: unknown): SupabaseBrokerClient {
  return {
    functions: {
      invoke: vi.fn(async () => ({ data: { data: payload }, error: null })),
    },
  } as unknown as SupabaseBrokerClient;
}

function earningRow(overrides: Record<string, unknown>) {
  return {
    created_at: "2026-12-10T10:00:00.000Z",
    updated_at: "2026-12-10T11:00:00.000Z",
    completed_at: "2026-12-10T10:30:00.000Z",
    final_price: null,
    actual_fare: null,
    ...overrides,
  };
}

function historyRow(overrides: Record<string, unknown>) {
  return {
    id: "ride-1",
    status: "completed",
    ride_mode: "motoboy",
    created_at: "2026-12-10T10:00:00.000Z",
    updated_at: "2026-12-10T11:00:00.000Z",
    origin: "Nordeste de Amaralina",
    destination: "Santa Cruz",
    location_precision: "region_label",
    feedback_roles: [],
    final_price: null,
    actual_fare: null,
    suggested_price: null,
    ...overrides,
  };
}

describe("onda17 (composição onda-pc-1) — dinheiro das leituras do motorista é fail-closed (>= 0 ou ausência)", () => {
  it("parseFareMoney (SSOT vigente): só dinheiro válido é preço; resto é ausência (null)", () => {
    expect(parseFareMoney(42.5)).toBe(42.5);
    expect(parseFareMoney(0)).toBe(0);
    expect(parseFareMoney(-0.01)).toBeNull();
    expect(parseFareMoney(-30)).toBeNull();
    expect(parseFareMoney(Number.NaN)).toBeNull();
    expect(parseFareMoney(Infinity)).toBeNull();
    expect(parseFareMoney(null)).toBeNull();
    expect(parseFareMoney(undefined)).toBeNull();
    // Regra da main (divergência consciente da lane): DECIMAL do Postgres
    // pode chegar como string via PostgREST/broker e normaliza; string que
    // não é DECIMAL limpo continua ausência.
    expect(parseFareMoney("50")).toBe(50);
    expect(parseFareMoney("50,00")).toBeNull();
    expect(parseFareMoney("abc")).toBeNull();
  });

  it("list de ganhos: preço negativo vira ausência, sem apagar a tarifa válida", async () => {
    const client = brokerClient({
      earnings: [
        earningRow({ final_price: -30, actual_fare: 50 }),
        earningRow({ final_price: 80, actual_fare: null }),
        earningRow({ final_price: 0, actual_fare: 25 }),
      ],
    });
    const rows = await DriverEarningsReadService.list("driver-1", {}, client);
    expect(rows).toHaveLength(3);
    expect(rows[0].final_price).toBeNull();
    expect(rows[0].actual_fare).toBe(50);
    expect(rows[1].final_price).toBe(80);
    // Zero é preço provado (corrida grátis), não ausência: não cai pro actual_fare.
    expect(rows[2].final_price).toBe(0);
  });

  it("total de ganhos: negativo nunca vira desconto no ganho do motorista", async () => {
    const client = brokerClient({
      earnings: [
        earningRow({ final_price: 100 }),
        earningRow({ final_price: -30, actual_fare: 50 }),
        earningRow({ actual_fare: -10 }),
        earningRow({ final_price: 25.5 }),
      ],
    });
    // 100 + 50 (final sujo cai pro actual válido) + 0 (actual sujo é ausência) + 25.5
    await expect(
      DriverEarningsReadService.total("driver-1", {}, client),
    ).resolves.toBe(175.5);
  });

  it("histórico: preços negativos viram ausência nos três campos de dinheiro", async () => {
    const client = brokerClient({
      rides: [
        historyRow({
          final_price: -45,
          actual_fare: -5,
          suggested_price: 60,
        }),
      ],
    });
    const rows = await DriverRideHistoryReadService.list({}, client);
    expect(rows).toHaveLength(1);
    expect(rows[0].final_price).toBeNull();
    expect(rows[0].actual_fare).toBeNull();
    expect(rows[0].suggested_price).toBe(60);
  });

  it("fiação: os dois serviços usam o SSOT parseFareMoney nos campos de dinheiro, sem nullableNumber nem driverMoney", () => {
    expect(earningsSource).toContain("parseFareMoney(row.final_price)");
    expect(earningsSource).toContain("parseFareMoney(row.actual_fare)");
    expect(historySource).toContain("parseFareMoney(row.final_price)");
    expect(historySource).toContain("parseFareMoney(row.actual_fare)");
    expect(historySource).toContain("parseFareMoney(row.suggested_price)");
    expect(earningsSource).toContain('from "./fareMoney"');
    expect(historySource).toContain('from "./fareMoney"');
    expect(earningsSource).not.toContain("nullableNumber");
    expect(historySource).not.toContain("nullableNumber");
    expect(earningsSource).not.toContain("driverMoney");
    expect(historySource).not.toContain("driverMoney");
  });
});
