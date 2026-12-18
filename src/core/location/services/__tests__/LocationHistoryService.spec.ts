import { beforeEach, describe, expect, it, vi } from "vitest";

type Payload = { data: unknown; error: { code?: string; message?: string } | null };
const payloads: Payload[] = [];
const calls: Array<[string, ...unknown[]]> = [];

function builder() {
  const chain: Record<string, unknown> = {};
  for (const method of ["insert", "select", "eq", "order", "limit", "delete", "lt"]) {
    chain[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return chain;
    };
  }
  chain.single = () => {
    calls.push(["single"]);
    return Promise.resolve(payloads.shift() ?? { data: null, error: null });
  };
  chain.maybeSingle = () => {
    calls.push(["maybeSingle"]);
    return Promise.resolve(payloads.shift() ?? { data: null, error: null });
  };
  chain.then = (
    resolve: (value: Payload) => unknown,
    reject?: (reason: unknown) => unknown,
  ) =>
    Promise.resolve(payloads.shift() ?? { data: [], error: null }).then(resolve, reject);
  return chain;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (table: string) => (calls.push(["from", table]), builder()) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/residence/services/ResidenceService", () => ({
  residenceService: { getPrimaryResidenceWithRelations: vi.fn() },
}));
vi.mock("@/core/service-areas", () => ({
  serviceAreasService: { getPrimaryServiceArea: vi.fn() },
}));

import { locationService } from "../LocationHistoryService";

const COLUMNS = "id,profile_id,latitude,longitude,accuracy,timestamp,created_at";
const row = {
  id: "h1",
  profile_id: "p1",
  latitude: -12.97,
  longitude: -38.5,
  accuracy: null,
  timestamp: "2026-12-17T12:00:00.000Z",
  created_at: "2026-12-17T12:00:01.000Z",
};

beforeEach(() => {
  payloads.length = 0;
  calls.length = 0;
});

describe("LocationHistoryService (onda 16 Mapa B)", () => {
  it("getLocationHistory usa projeção explícita, ordem determinística e limit padrão", async () => {
    payloads.push({ data: [row], error: null });
    const result = await locationService.getLocationHistory("p1");
    expect(result).toEqual([{ ...row, accuracy: undefined }]);
    expect(calls).toContainEqual(["from", "location_history"]);
    expect(calls).toContainEqual(["select", COLUMNS]);
    expect(calls.some((c) => c[0] === "select" && c[1] === "*")).toBe(false);
    expect(calls).toContainEqual(["eq", "profile_id", "p1"]);
    expect(calls).toContainEqual(["order", "created_at", { ascending: false }]);
    expect(calls).toContainEqual(["order", "id", { ascending: false }]);
    expect(calls).toContainEqual(["limit", 100]);
  });

  it("getLocationHistory aplica teto de 1000 e piso de 1 ao limit do chamador", async () => {
    payloads.push({ data: [], error: null }, { data: [], error: null });
    await locationService.getLocationHistory("p1", 5000);
    await locationService.getLocationHistory("p1", 0);
    const limits = calls.filter((c) => c[0] === "limit").map((c) => c[1]);
    expect(limits).toEqual([1000, 1]);
  });

  it("getLocationHistory vazio real retorna [], mas erro lança (erro ≠ vazio)", async () => {
    payloads.push({ data: [], error: null });
    await expect(locationService.getLocationHistory("p1")).resolves.toEqual([]);
    payloads.push({ data: null, error: { code: "57014", message: "timeout" } });
    await expect(locationService.getLocationHistory("p1")).rejects.toMatchObject({
      code: "57014",
    });
  });

  it("getLastLocation sem histórico retorna null via maybeSingle, com projeção explícita", async () => {
    payloads.push({ data: null, error: null });
    await expect(locationService.getLastLocation("p1")).resolves.toBeNull();
    expect(calls).toContainEqual(["select", COLUMNS]);
    expect(calls).toContainEqual(["limit", 1]);
    expect(calls).toContainEqual(["maybeSingle"]);
    expect(calls.some((c) => c[0] === "single")).toBe(false);
  });

  it("getLastLocation com histórico mapeia a linha; erro lança (erro ≠ null)", async () => {
    payloads.push({ data: row, error: null });
    await expect(locationService.getLastLocation("p1")).resolves.toEqual({
      ...row,
      accuracy: undefined,
    });
    payloads.push({ data: null, error: { code: "42501", message: "rls" } });
    await expect(locationService.getLastLocation("p1")).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("saveLocation projeta colunas explícitas e erro lança (erro ≠ null)", async () => {
    payloads.push({ data: row, error: null });
    const saved = await locationService.saveLocation({
      profile_id: "p1",
      latitude: row.latitude,
      longitude: row.longitude,
      timestamp: row.timestamp,
    });
    expect(saved?.id).toBe("h1");
    expect(calls).toContainEqual(["select", COLUMNS]);
    payloads.push({ data: null, error: { code: "42501", message: "rls" } });
    await expect(
      locationService.saveLocation({
        profile_id: "p1",
        latitude: 0,
        longitude: 0,
        timestamp: row.timestamp,
      }),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("cleanOldHistory deleta só do próprio perfil, com corte por data", async () => {
    payloads.push({ data: null, error: null });
    await expect(locationService.cleanOldHistory("p1", 30)).resolves.toBe(true);
    expect(calls).toContainEqual(["from", "location_history"]);
    expect(calls).toContainEqual(["delete"]);
    expect(calls).toContainEqual(["eq", "profile_id", "p1"]);
    const lt = calls.find((c) => c[0] === "lt");
    expect(lt?.[1]).toBe("created_at");
    expect(typeof lt?.[2]).toBe("string");
  });

  it("cleanOldHistory sem profileId ou daysOld inválido recusa sem tocar o banco", async () => {
    await expect(locationService.cleanOldHistory("")).rejects.toThrow(/profileId/);
    await expect(locationService.cleanOldHistory("p1", -1)).rejects.toThrow(/daysOld/);
    await expect(locationService.cleanOldHistory("p1", Number.NaN)).rejects.toThrow(
      /daysOld/,
    );
    expect(calls).toEqual([]);
  });

  it("cleanOldHistory erro lança (erro ≠ false/toast de sucesso)", async () => {
    payloads.push({ data: null, error: { code: "42501", message: "rls" } });
    await expect(locationService.cleanOldHistory("p1")).rejects.toMatchObject({
      code: "42501",
    });
  });
});
