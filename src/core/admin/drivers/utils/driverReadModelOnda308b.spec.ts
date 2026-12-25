/**
 * Onda 308B — read model admin de motoristas fail-closed.
 *
 * Antes (useDriverManagement.loadDrivers): linha malformada era filtrada
 * em silêncio (total/pendentes/aprovados/online/corridas afirmados sobre
 * subconjunto), nome ausente virava "Motorista" inventado, rating/
 * total_rides ausentes viravam 0, Boolean("false") virava online/
 * verificado e profile_id duplicado contava em dobro.
 */
import { describe, expect, it } from "vitest";
import { mapAdminDriverRows } from "./driverReadModel";
import type { DriverModerationRow } from "@/core/admin/services/AdminDriverModerationService";

const row = {
  profile_id: "p1",
  name: "Ana",
  avatar_url: null,
  vehicle_plate: "ABC1D23",
  vehicle_model: "Moto",
  vehicle_year: 2022,
  license_number: "123",
  license_category: "A",
  license_expiry: null,
  license_state: "BA",
  is_verified: true,
  is_online: true,
  rating: 4.5,
  total_rides: 10,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: null,
  neighborhood: "Centro",
  city: "Salvador",
};

const moderation = new Map<string, DriverModerationRow>([
  [
    "p1",
    {
      id: "p1",
      verification_status: "verified",
      verification_rejection_reason: null,
      is_suspended: false,
      suspended_at: null,
      suspended_until: null,
      suspension_reason: null,
    },
  ],
]);

describe("mapAdminDriverRows onda308b", () => {
  it("mapeia linha válida e vazio comprovado", () => {
    expect(mapAdminDriverRows([], new Map())).toEqual([]);
    const [driver] = mapAdminDriverRows([row], moderation);
    expect(driver).toMatchObject({
      id: "p1",
      name: "Ana",
      is_online: true,
      rating: 4.5,
      total_rides: 10,
      verification_status: "verified",
      is_suspended: false,
    });
  });

  it("linha malformada lança em vez de sumir do total", () => {
    expect(() => mapAdminDriverRows([{ name: "x" }], moderation)).toThrow();
    expect(() => mapAdminDriverRows([null], moderation)).toThrow();
    expect(() =>
      mapAdminDriverRows([{ ...row, profile_id: " " }], moderation),
    ).toThrow();
    expect(() =>
      mapAdminDriverRows([{ ...row, created_at: "lixo" }], moderation),
    ).toThrow();
  });

  it("nome não provado não vira 'Motorista' inventado", () => {
    expect(() =>
      mapAdminDriverRows([{ ...row, name: null }], moderation),
    ).toThrow();
    expect(() =>
      mapAdminDriverRows([{ ...row, name: "  " }], moderation),
    ).toThrow();
  });

  it("rating/total_rides fora do contrato lançam, sem 0 inventado", () => {
    for (const bad of [
      { rating: null },
      { rating: 99 },
      { rating: Number.NaN },
      { total_rides: null },
      { total_rides: -1 },
      { total_rides: 1.5 },
    ]) {
      expect(() => mapAdminDriverRows([{ ...row, ...bad }], moderation)).toThrow();
    }
  });

  it("booleanos estritos: 'false' não vira online/verificado", () => {
    expect(() =>
      mapAdminDriverRows([{ ...row, is_online: "false" }], moderation),
    ).toThrow();
    expect(() =>
      mapAdminDriverRows([{ ...row, is_verified: "false" }], moderation),
    ).toThrow();
    expect(() =>
      mapAdminDriverRows([{ ...row, is_online: undefined }], moderation),
    ).toThrow();
  });

  it("duplicado e moderação ausente lançam", () => {
    expect(() => mapAdminDriverRows([row, row], moderation)).toThrow();
    expect(() => mapAdminDriverRows([row], new Map())).toThrow();
  });

  it("suspenso provado atravessa; is_suspended não-booleano lança", () => {
    const suspended = new Map<string, DriverModerationRow>([
      ["p1", { ...moderation.get("p1")!, is_suspended: true }],
    ]);
    expect(mapAdminDriverRows([row], suspended)[0].is_suspended).toBe(true);
    const bad = new Map<string, DriverModerationRow>([
      [
        "p1",
        {
          ...moderation.get("p1")!,
          is_suspended: "false" as unknown as boolean,
        },
      ],
    ]);
    expect(() => mapAdminDriverRows([row], bad)).toThrow();
  });
});
