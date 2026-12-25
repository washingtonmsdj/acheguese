import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 349B (busca): a busca admin de empresas (/admin/empresas via
// AdminBusinessesPage, placeholder "Buscar por nome...") so casava
// `business_name` via ilike de frase; o slug exibido na tabela
// ("/farmacia-sao-jose") nunca casava e termo impesquisavel ("%%%")
// sanitizava para null e a query rodava SEM filtro, listando todas
// como se tivessem casado. Correcao: SSOT buildSafeOrILikeFilter em
// business_name/slug (termo exato + variante sem acento; multi-termo
// AND herdado do SSOT) e impesquisavel falha fechado sem consultar.

type Payload = {
  data: unknown[] | null;
  error: { message: string } | null;
};

const mocks = vi.hoisted(() => {
  const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
  let businessPayload: Payload = { data: [], error: null };

  function makeBuilder(table: string) {
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "eq", "ilike", "in", "or", "order", "limit"]) {
      builder[method] = (...args: unknown[]) => {
        calls.push({ table, method, args });
        return builder;
      };
    }
    builder.maybeSingle = async () => ({ data: null, error: null });
    builder.then = (
      resolve: (value: Payload) => unknown,
      reject?: (reason: unknown) => unknown,
    ) =>
      Promise.resolve(
        table === "business_data" ? businessPayload : { data: [], error: null },
      ).then(resolve, reject);
    return builder;
  }

  const mockFrom = vi.fn((table: string) => makeBuilder(table));
  return {
    calls,
    mockFrom,
    setBusinessPayload: (payload: Payload) => {
      businessPayload = payload;
    },
  };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.mockFrom },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({ profileService: {} }));
vi.mock("@/core/admin/services/AdminMotoboyReadService", () => ({
  AdminMotoboyReadService: { countDeliveredBySource: vi.fn(async () => 0) },
}));
vi.mock("@/core/business/services/BusinessService", () => ({ BusinessService: {} }));
vi.mock("@/core/analytics/AnalyticsService", () => ({ AnalyticsService: {} }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { AdminService } from "../AdminService";

const row = {
  id: "biz-1",
  profile_id: "profile-1",
  business_name: "Farmácia São José",
  slug: "farmacia-sao-jose",
  status: "active",
  created_at: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.mockFrom.mockClear();
  mocks.setBusinessPayload({ data: [row], error: null });
});

describe("AdminService.listBusinesses busca SSOT (onda 349B)", () => {
  it("termo casa business_name e slug com variante sem acento", async () => {
    const result = await AdminService.listBusinesses({ search: "farmacia" });

    expect(result.error).toBeNull();
    expect(result.data?.map((b) => b.id)).toEqual(["biz-1"]);
    expect(
      mocks.calls.filter((c) => c.table === "business_data" && c.method === "ilike"),
    ).toHaveLength(0);
    const orCalls = mocks.calls.filter(
      (c) => c.table === "business_data" && c.method === "or",
    );
    expect(orCalls).toHaveLength(1);
    const filter = orCalls[0].args[0] as string;
    for (const column of ["business_name", "slug"]) {
      expect(filter).toContain(`${column}.ilike.%farmacia%`);
      expect(filter).toContain(`${column}.ilike.%f_rm____%`);
    }
  });

  it("impesquisavel falha fechado sem consultar nem listar todas", async () => {
    const result = await AdminService.listBusinesses({ search: "%%%" });

    expect(result).toEqual({ data: [], error: null });
    expect(mocks.mockFrom).not.toHaveBeenCalled();
  });

  it("so espacos lista sem filtro de texto", async () => {
    const result = await AdminService.listBusinesses({ search: "   " });

    expect(result.error).toBeNull();
    expect(result.data?.map((b) => b.id)).toEqual(["biz-1"]);
    expect(
      mocks.calls.filter(
        (c) =>
          c.table === "business_data" && (c.method === "or" || c.method === "ilike"),
      ),
    ).toHaveLength(0);
  });

  it("sem termo lista identico", async () => {
    const result = await AdminService.listBusinesses();

    expect(result.error).toBeNull();
    expect(result.data?.map((b) => b.id)).toEqual(["biz-1"]);
  });

  it("erro de leitura propaga (erro nao vira vazio)", async () => {
    mocks.setBusinessPayload({ data: null, error: { message: "boom" } });

    const result = await AdminService.listBusinesses({ search: "farmacia" });

    expect(result).toEqual({ data: null, error: "boom" });
  });
});
