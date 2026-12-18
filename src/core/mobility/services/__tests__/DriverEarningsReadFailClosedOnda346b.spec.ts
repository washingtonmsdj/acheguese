import { describe, expect, it, vi } from "vitest";

import type { SupabaseBrokerClient } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { DriverEarningsReadService } from "../DriverEarningsReadService";

/**
 * Onda 346B (Mobilidade2) — resíduo da 344B: `DriverEarningsReadService`
 * devolvia `[]` para payload inválido e descartava em silêncio linhas sem
 * data, afirmando "sem ganhos"/total menor sem prova. Erro ≠ vazio:
 * payload/linha sem prova lança; vazio provado continua `[]`/0; dinheiro
 * inválido continua ausência pelo SSOT `parseFareMoney` (onda 17).
 */

function brokerClient(payload: unknown): SupabaseBrokerClient {
  return {
    functions: {
      invoke: vi.fn(async () => ({ data: { data: payload }, error: null })),
    },
  } as unknown as SupabaseBrokerClient;
}

function earningRow(overrides: Record<string, unknown> = {}) {
  return {
    created_at: "2026-12-10T10:00:00.000Z",
    updated_at: "2026-12-10T11:00:00+00:00",
    completed_at: "2026-12-10T07:30:00-03:00",
    final_price: 50,
    actual_fare: null,
    ...overrides,
  };
}

describe("onda346b — leitura de ganhos do motorista é fail-closed", () => {
  it("payload sem lista provada é erro, nunca 'sem ganhos'", async () => {
    for (const payload of [{}, { earnings: null }, { earnings: "x" }, { earnings: {} }]) {
      await expect(
        DriverEarningsReadService.list("driver-1", {}, brokerClient(payload)),
      ).rejects.toThrow(/sem lista provada/);
    }
    await expect(
      DriverEarningsReadService.total("driver-1", {}, brokerClient({})),
    ).rejects.toThrow(/sem lista provada/);
  });

  it("vazio provado continua vazio e total zero provado continua zero", async () => {
    await expect(
      DriverEarningsReadService.list("driver-1", {}, brokerClient({ earnings: [] })),
    ).resolves.toEqual([]);
    await expect(
      DriverEarningsReadService.total(
        "driver-1",
        {},
        brokerClient({ earnings: [earningRow({ final_price: 0 })] }),
      ),
    ).resolves.toBe(0);
  });

  it("linha sem timestamp provado não some em silêncio nem entra no total", async () => {
    const badRows = [
      null,
      "linha",
      earningRow({ created_at: undefined }),
      earningRow({ updated_at: "  " }),
      earningRow({ created_at: "ontem" }),
      earningRow({ created_at: "2026-12-10" }), // sem hora/fuso: meia-noite inventada
      earningRow({ created_at: "2026-02-30T10:00:00.000Z" }), // calendário impossível
      earningRow({ completed_at: "2026-12-10T25:00:00.000Z" }),
      earningRow({ completed_at: 123 }),
    ];
    for (const bad of badRows) {
      await expect(
        DriverEarningsReadService.list(
          "driver-1",
          {},
          brokerClient({ earnings: [earningRow(), bad] }),
        ),
      ).rejects.toThrow(/linha de ganhos 1 inválida/);
    }
  });

  it("completed_at ausente é ausência legítima; timestamps com offset são preservados", async () => {
    const rows = await DriverEarningsReadService.list(
      "driver-1",
      {},
      brokerClient({ earnings: [earningRow({ completed_at: null })] }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].completed_at).toBeNull();
    expect(rows[0].updated_at).toBe("2026-12-10T11:00:00+00:00");
  });

  it("dinheiro inválido continua ausência (SSOT onda 17), sem apagar a linha", async () => {
    const rows = await DriverEarningsReadService.list(
      "driver-1",
      {},
      brokerClient({
        earnings: [earningRow({ final_price: -30, actual_fare: 50 })],
      }),
    );
    expect(rows[0].final_price).toBeNull();
    expect(rows[0].actual_fare).toBe(50);
  });

  it("janela não provada (sinceIso/limit) recusa antes de consultar o broker", async () => {
    const client = brokerClient({ earnings: [] });
    await expect(
      DriverEarningsReadService.list("driver-1", { sinceIso: "2026-12-01" }, client),
    ).rejects.toThrow(/sinceIso inválido/);
    await expect(
      DriverEarningsReadService.list("driver-1", { limit: 0 }, client),
    ).rejects.toThrow(/limit inválido/);
    await expect(
      DriverEarningsReadService.list("driver-1", { limit: 1.5 }, client),
    ).rejects.toThrow(/limit inválido/);
    expect(client.functions.invoke).not.toHaveBeenCalled();
  });
});
