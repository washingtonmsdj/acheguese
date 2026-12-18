import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveDriverStatsSummary } from "../driverDataRecord";
import {
  resolveCompletedRidePaymentRows,
  sumFareAmounts,
} from "../fareMoney";

// Onda47: os dois casts integrais restantes do DriverService.
// getDriverStats adotava o unknown da projecao de 13 campos com
// `as Partial<DriverDataRecord> | null` — linha de outro perfil nascia
// estatistica do pedido e payload truthy nao-registro "provava" stats.
// getWeeklyEarnings/sumCompletedRidePayments adotavam o unknown[] com
// `as DbRideData[]` — linha nula derrubava com TypeError e created_at
// numerico/booleano nascia semana (epoch). Dinheiro/rating/contagem ja
// eram julgados (fareMoney/driverRating/driverCount); o residual era
// forma + identidade, provados agora nos juizes SSOT existentes.
describe("stats do motorista (DriverService) fail-closed (onda47)", () => {
  const statsRow = {
    profile_id: "profile-1",
    rating: 4.8,
    total_rides: 31,
    total_rides_completed: 30,
    is_verified: true,
    created_at: "2026-04-19T10:00:00Z",
  };

  it("puro: resolve exatamente nos campos consumidos, fora da projecao nao nasce", () => {
    const resolved = resolveDriverStatsSummary(statsRow, "profile-1");
    expect(resolved).toEqual({
      profile_id: "profile-1",
      rating: 4.8,
      total_rides: 31,
    });
    expect(resolved).not.toHaveProperty("is_verified");
    expect(resolved).not.toHaveProperty("total_rides_completed");
  });

  it("puro: linha de outro perfil nao vira stats do pedido", () => {
    expect(resolveDriverStatsSummary(statsRow, "profile-2")).toBeNull();
    expect(
      resolveDriverStatsSummary({ ...statsRow, profile_id: "" }, "profile-1"),
    ).toBeNull();
    expect(
      resolveDriverStatsSummary({ ...statsRow, profile_id: 42 }, "profile-1"),
    ).toBeNull();
  });

  it("puro: payload truthy nao-registro nao prova stats", () => {
    expect(resolveDriverStatsSummary("linha", "profile-1")).toBeNull();
    expect(resolveDriverStatsSummary(42, "profile-1")).toBeNull();
    expect(resolveDriverStatsSummary(true, "profile-1")).toBeNull();
    expect(resolveDriverStatsSummary([], "profile-1")).toBeNull();
    expect(resolveDriverStatsSummary(null, "profile-1")).toBeNull();
  });

  it("puro: campo sujo vira ausencia, nunca valor coagido", () => {
    expect(
      resolveDriverStatsSummary(
        { ...statsRow, rating: 99, total_rides: 2.7 },
        "profile-1",
      ),
    ).toEqual({ profile_id: "profile-1", rating: null, total_rides: null });
    expect(
      resolveDriverStatsSummary(
        { ...statsRow, rating: "4.8", total_rides: "31" },
        "profile-1",
      ),
    ).toEqual({ profile_id: "profile-1", rating: null, total_rides: null });
  });
});

describe("linhas de pagamento concluidas fail-closed (onda47)", () => {
  it("puro: linha valida resolve na projecao de 3 campos, DECIMAL normaliza", () => {
    const rows = resolveCompletedRidePaymentRows([
      {
        created_at: "2026-06-10T09:00:00Z",
        final_price: "25.50",
        actual_fare: 20,
        driver_profile_id: "outro",
      },
    ]);
    expect(rows).toEqual([
      {
        created_at: "2026-06-10T09:00:00Z",
        final_price: 25.5,
        actual_fare: 20,
      },
    ]);
    expect(rows[0]).not.toHaveProperty("driver_profile_id");
  });

  it("puro: linha nula/nao-objeto cai sem derrubar a soma", () => {
    const rows = resolveCompletedRidePaymentRows([
      null,
      "linha",
      42,
      [],
      { created_at: "2026-06-10T09:00:00Z", final_price: 30, actual_fare: null },
    ]);
    expect(rows).toHaveLength(1);
    expect(sumFareAmounts(rows)).toBe(30);
  });

  it("puro: payload que nao e array vira lista vazia", () => {
    expect(resolveCompletedRidePaymentRows(null)).toEqual([]);
    expect(resolveCompletedRidePaymentRows({ created_at: "x" })).toEqual([]);
    expect(resolveCompletedRidePaymentRows("linhas")).toEqual([]);
  });

  it("puro: created_at nao-string ou nao-data vira ausencia, linha ainda conta no total", () => {
    const rows = resolveCompletedRidePaymentRows([
      { created_at: 0, final_price: 10, actual_fare: null },
      { created_at: true, final_price: 10, actual_fare: null },
      { created_at: "nao-e-data", final_price: 10, actual_fare: null },
      { created_at: "", final_price: 10, actual_fare: null },
      { final_price: 10, actual_fare: null },
    ]);
    expect(rows.map((row) => row.created_at)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
    // Sem semana inventada, mas o dinheiro provado nao some do total.
    expect(sumFareAmounts(rows)).toBe(50);
  });

  it("puro: fare sujo nasce ausencia e o fallback legado segue valendo", () => {
    const rows = resolveCompletedRidePaymentRows([
      {
        created_at: "2026-06-10T09:00:00Z",
        final_price: -30,
        actual_fare: 25,
      },
      {
        created_at: "2026-06-11T09:00:00Z",
        final_price: 10.999,
        actual_fare: "lixo",
      },
    ]);
    expect(rows).toEqual([
      { created_at: "2026-06-10T09:00:00Z", final_price: null, actual_fare: 25 },
      { created_at: "2026-06-11T09:00:00Z", final_price: null, actual_fare: null },
    ]);
    expect(sumFareAmounts(rows)).toBe(25);
  });

  it("fiacao: DriverService prova forma/identidade pelas barreiras, sem cast integral", () => {
    const service = readFileSync(
      "src/core/mobility/services/DriverService.ts",
      "utf8",
    );
    expect(service).not.toContain("as DbRideData");
    expect(service).not.toContain("as Partial<");
    expect(service).not.toContain("DbRideData");
    expect(service).toContain("resolveDriverStatsSummary(");
    expect(
      service.match(/resolveCompletedRidePaymentRows\(/g),
    ).toHaveLength(2);
    // Fiacao onda22 preservada (guard de statusFailClosed).
    expect(service).toContain("sumFareAmounts(payments)");
    expect(service).toContain(
      "resolveFareAmount(row.final_price, row.actual_fare)",
    );
    expect(service).toContain("normalizeRideCount(data.total_rides)");
    expect(service).toContain("normalizeDriverRating(data.rating)");
    expect(service).toContain("Number.isNaN(createdAt.getTime())");
  });
});
