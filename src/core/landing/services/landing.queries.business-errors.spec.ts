/**
 * Onda 21 — erro visível na vitrine de empresas da landing: outage
 * rejeita (useQuery expõe isError -> estado de erro + retry), em vez
 * de [] que a página mostrava como "em breve empresas aparecerão".
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getBusinesses: vi.fn(),
  nationalResult: { data: null as unknown, error: null as unknown },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "order"]) {
        chain[m] = () => chain;
      }
      chain.limit = () => Promise.resolve(mocks.nationalResult);
      return chain;
    },
  },
}));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: { getBusinesses: mocks.getBusinesses },
}));
vi.mock("@/core/authorization/services/RoleService", () => ({
  RoleService: { isAdmin: vi.fn() },
}));

import { getNationalBusinesses, getVerifiedBusinesses } from "./landing.queries";

describe("landing.queries empresas — erro != vazio (onda 21)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.nationalResult = { data: null, error: null };
  });

  it("getVerifiedBusinesses rejeita quando a leitura de empresas falha", async () => {
    mocks.getBusinesses.mockRejectedValue(new Error("postgrest down"));
    await expect(getVerifiedBusinesses()).rejects.toThrow("postgrest down");
  });

  it("getVerifiedBusinesses: nenhuma verificada genuína continua []", async () => {
    mocks.getBusinesses.mockResolvedValue([
      { id: "b1", name: "Loja", is_verified: false, is_premium: false },
    ]);
    await expect(getVerifiedBusinesses()).resolves.toEqual([]);
  });

  it("getNationalBusinesses rejeita em erro PostgREST", async () => {
    mocks.nationalResult = { data: null, error: { message: "544" } };
    await expect(getNationalBusinesses()).rejects.toEqual({ message: "544" });
  });

  it("getNationalBusinesses: vazio genuíno continua []", async () => {
    mocks.nationalResult = { data: [], error: null };
    await expect(getNationalBusinesses()).resolves.toEqual([]);
  });
});
