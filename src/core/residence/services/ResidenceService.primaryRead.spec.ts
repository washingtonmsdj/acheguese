import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = {
  data: unknown;
  error: { code?: string; message: string } | null;
};

const state = vi.hoisted(() => ({
  results: [] as Array<Result | Error>,
  fromCalls: 0,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      state.fromCalls += 1;
      const next = (): Promise<Result> => {
        const result = state.results.shift() ?? { data: null, error: null };
        return result instanceof Error
          ? Promise.reject(result)
          : Promise.resolve(result);
      };
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.in = () => builder;
      builder.order = () => builder;
      builder.range = () => builder;
      builder.maybeSingle = () => next();
      builder.then = (
        onFulfilled: (value: Result) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) => next().then(onFulfilled, onRejected);
      return builder;
    },
  },
}));

import { residenceService } from "./ResidenceService";

const ok = (data: unknown): Result => ({ data, error: null });
const fail = (code?: string): Result => ({
  data: null,
  error: { code, message: "boom" },
});

beforeEach(() => {
  state.results = [];
  state.fromCalls = 0;
});

describe("leitura da residência principal: erro não é vazio (onda 285A)", () => {
  it("getPrimaryResidence: erro de leitura propaga, não vira null", async () => {
    state.results = [fail()];
    await expect(
      residenceService.getPrimaryResidence("user-1"),
    ).rejects.toThrow("Failed to fetch primary residence");
  });

  it("getPrimaryResidence: falha de rede (rejeição) propaga", async () => {
    state.results = [new Error("network down")];
    await expect(
      residenceService.getPrimaryResidence("user-1"),
    ).rejects.toThrow("network down");
  });

  it("getPrimaryResidence: duas principais (PGRST116) é defeito, não vazio", async () => {
    state.results = [fail("PGRST116")];
    await expect(
      residenceService.getPrimaryResidence("user-1"),
    ).rejects.toThrow("Failed to fetch primary residence");
  });

  it("getPrimaryResidence: 0 linhas é null legítimo (sem principal)", async () => {
    state.results = [ok(null)];
    await expect(
      residenceService.getPrimaryResidence("user-1"),
    ).resolves.toBeNull();
  });

  it("getPrimaryResidence: linha encontrada é retornada", async () => {
    const row = { id: "res-1", location_id: "loc-1", is_primary: true };
    state.results = [ok(row)];
    await expect(
      residenceService.getPrimaryResidence("user-1"),
    ).resolves.toEqual(row);
  });

  it("getPrimaryResidenceWithRelations: erro propaga (catch não engole)", async () => {
    state.results = [fail()];
    await expect(
      residenceService.getPrimaryResidenceWithRelations("user-1"),
    ).rejects.toThrow("Failed to fetch primary residence with relations");
  });

  it("getPrimaryResidenceWithRelations: 0 linhas é null legítimo", async () => {
    state.results = [ok(null)];
    await expect(
      residenceService.getPrimaryResidenceWithRelations("user-1"),
    ).resolves.toBeNull();
  });

  it("countPrimaryResidencesByLocationIds: erro propaga, não vira 0 moradores", async () => {
    state.results = [fail()];
    await expect(
      residenceService.countPrimaryResidencesByLocationIds(["loc-1"]),
    ).rejects.toEqual({ message: "boom" });
  });

  it("countPrimaryResidencesByLocationIds: sem ids é mapa vazio sem consultar", async () => {
    await expect(
      residenceService.countPrimaryResidencesByLocationIds([]),
    ).resolves.toEqual(new Map());
    expect(state.fromCalls).toBe(0);
  });

  it("countPrimaryResidencesByLocationIds: conta linhas por localização", async () => {
    state.results = [
      ok([{ location_id: "loc-1" }, { location_id: "loc-1" }, { location_id: "loc-2" }]),
    ];
    await expect(
      residenceService.countPrimaryResidencesByLocationIds(["loc-1", "loc-2"]),
    ).resolves.toEqual(
      new Map([
        ["loc-1", 2],
        ["loc-2", 1],
      ]),
    );
  });
});
