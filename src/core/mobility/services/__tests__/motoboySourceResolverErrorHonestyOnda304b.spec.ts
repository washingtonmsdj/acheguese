import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data: unknown; error: unknown };

const state = vi.hoisted(() => ({
  queues: new Map<string, Result[]>(),
  calls: [] as string[],
  getProfileById: vi.fn(),
  findLocationById: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      state.calls.push(table);
      const builder: Record<string, unknown> = {};
      for (const method of ["select", "eq", "in", "order", "limit"]) {
        builder[method] = () => builder;
      }
      builder.maybeSingle = async () => {
        const queue = state.queues.get(table) ?? [];
        const next = queue.shift();
        if (!next) throw new Error(`sem resultado mockado para ${table}`);
        return next;
      };
      return builder;
    },
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfileById: state.getProfileById },
}));

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({ findById: state.findLocationById }),
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { MotoboySourceResolverService } from "../MotoboySourceResolverService";

const ok = (data: unknown): Result => ({ data, error: null });
const fail = (message = "rls negou"): Result => ({
  data: null,
  error: new Error(message),
});
const businessRow = {
  id: "biz-1",
  profile_id: "prof-1",
  business_name: "Loja",
  location_id: "loc-1",
  business_city: "Salvador",
};

function queue(table: string, ...results: Result[]) {
  state.queues.set(table, [...(state.queues.get(table) ?? []), ...results]);
}

beforeEach(() => {
  state.queues.clear();
  state.calls.length = 0;
  state.getProfileById.mockReset();
  state.findLocationById.mockReset();
});

describe("MotoboySourceResolverService — erro ≠ ausência (onda 304B)", () => {
  it("erro ao ler business_data propaga e não tenta o fallback por perfil", async () => {
    queue("business_data", fail());
    await expect(
      MotoboySourceResolverService.getBusinessDataFromSource("biz-1"),
    ).rejects.toThrow("rls negou");
    expect(state.calls).toEqual(["business_data"]);
  });

  it("erro ao ler gastronomy_profiles propaga em vez de virar sem empresa", async () => {
    queue("business_data", ok(null), ok(null));
    queue("gastronomy_profiles", fail("timeout"));
    await expect(
      MotoboySourceResolverService.resolveBusinessDataIdFromSource("src-1"),
    ).rejects.toThrow("timeout");
  });

  it("vínculo gastronomy provado mas empresa ausente é erro, não null", async () => {
    queue("business_data", ok(null), ok(null), ok(null));
    queue("gastronomy_profiles", ok({ business_id: "biz-9" }));
    await expect(
      MotoboySourceResolverService.getBusinessDataFromSource("src-1"),
    ).rejects.toThrow(/biz-9/);
  });

  it("erro de assinatura propaga; plano presente sem código lança; ausência é undefined", async () => {
    queue("business_data", ok(businessRow));
    queue("user_subscriptions", fail("assinatura ilegível"));
    await expect(
      MotoboySourceResolverService.resolvePlanTier("business", "biz-1"),
    ).rejects.toThrow("assinatura ilegível");

    queue("business_data", ok(businessRow));
    queue("user_subscriptions", ok({ plan_code: null }));
    await expect(
      MotoboySourceResolverService.resolvePlanTier("business", "biz-1"),
    ).rejects.toThrow(/plan_code/);

    queue("business_data", ok(businessRow));
    queue("user_subscriptions", ok(null));
    await expect(
      MotoboySourceResolverService.resolvePlanTier("business", "biz-1"),
    ).resolves.toBeUndefined();
  });

  it("erro de perfil propaga; perfil ausente comprovado é null", async () => {
    state.getProfileById.mockRejectedValueOnce(new Error("perfil ilegível"));
    await expect(
      MotoboySourceResolverService.getProfileSummaryById("prof-1"),
    ).rejects.toThrow("perfil ilegível");

    state.getProfileById.mockResolvedValueOnce(null);
    await expect(
      MotoboySourceResolverService.getProfileSummaryById("prof-1"),
    ).resolves.toBeNull();
  });

  it("erro de localização propaga, linha de outra localização lança, ausência é null", async () => {
    state.findLocationById.mockRejectedValueOnce(
      new Error("localização ilegível"),
    );
    await expect(
      MotoboySourceResolverService.getLocationSummaryById("loc-1"),
    ).rejects.toThrow("localização ilegível");

    state.findLocationById.mockResolvedValueOnce({
      id: "loc-2",
      name: "Outra",
      full_name: null,
      metadata: null,
    });
    await expect(
      MotoboySourceResolverService.getLocationSummaryById("loc-1"),
    ).rejects.toThrow(/loc-1/);

    state.findLocationById.mockResolvedValueOnce(null);
    await expect(
      MotoboySourceResolverService.getLocationSummaryById("loc-1"),
    ).resolves.toBeNull();
  });

  it("ausência comprovada em toda a cadeia continua null/undefined", async () => {
    queue("business_data", ok(null), ok(null));
    queue("gastronomy_profiles", ok(null));
    await expect(
      MotoboySourceResolverService.getBusinessDataFromSource("src-1"),
    ).resolves.toBeNull();

    state.getProfileById.mockResolvedValueOnce(null);
    queue("business_data", ok(null), ok(null));
    queue("gastronomy_profiles", ok(null));
    await expect(
      MotoboySourceResolverService.resolveLocationIdFromSource("src-1"),
    ).resolves.toBeUndefined();
  });

  it("caminho feliz preservado: empresa por perfil e localização via empresa", async () => {
    queue("business_data", ok(null), ok(businessRow));
    await expect(
      MotoboySourceResolverService.getBusinessDataFromSource("prof-1"),
    ).resolves.toEqual(businessRow);

    state.getProfileById.mockResolvedValueOnce({
      id: "prof-1",
      name: "Loja",
      location_id: null,
    });
    queue("business_data", ok(businessRow), ok(businessRow));
    await expect(
      MotoboySourceResolverService.resolveLocationIdFromSource("biz-1"),
    ).resolves.toBe("loc-1");
  });

  it("id vazio falha fechado sem consultar", async () => {
    await expect(
      MotoboySourceResolverService.getBusinessDataFromSource("  "),
    ).rejects.toThrow(/obrigatório/);
    await expect(
      MotoboySourceResolverService.getLocationSummaryById(""),
    ).rejects.toThrow(/obrigatório/);
    expect(state.calls).toEqual([]);
    expect(state.getProfileById).not.toHaveBeenCalled();
  });
});
