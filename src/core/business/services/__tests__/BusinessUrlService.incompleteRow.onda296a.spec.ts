import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  in: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));

import { BusinessUrlService } from "../BusinessUrlService";

const complete = {
  profile_id: "business-1",
  slug: "padaria-x",
  is_premium: false,
  location: { geographic_path: "/br/ba/salvador/pituba" },
};

describe("BusinessUrlService onda296a: linha encontrada incompleta nao e 404/null", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    const chain = {
      select: mocks.select,
      eq: mocks.eq,
      in: mocks.in,
      maybeSingle: mocks.maybeSingle,
    };
    mocks.from.mockReturnValue(chain);
    mocks.select.mockReturnValue(chain);
    mocks.eq.mockReturnValue(chain);
    mocks.in.mockReturnValue(chain);
  });

  it.each([
    ["sem slug", { ...complete, slug: null }],
    ["sem profile_id", { ...complete, profile_id: null }],
    ["sem geographic_path", { ...complete, location: null }],
    ["geographic_path vazio", { ...complete, location: { geographic_path: "" } }],
  ])("resolveById %s rejeita (empresa existe, contexto corrompido)", async (_name, data) => {
    mocks.maybeSingle.mockResolvedValueOnce({ data, error: null });
    await expect(BusinessUrlService.resolveById("business-1")).rejects.toThrow(
      /incomplet/i,
    );
  });

  it("resolveById sem linha continua null provado", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    await expect(BusinessUrlService.resolveById("business-1")).resolves.toBeNull();
  });

  const territory = () =>
    BusinessUrlService.resolveByTerritoryAndSlug("ba", "salvador", "pituba", "padaria-x");

  it.each([
    ["sem geographic_path", { ...complete, location: null }],
    ["sem profile_id", { ...complete, profile_id: null }],
    ["sem slug", { ...complete, slug: null }],
  ])("resolveByTerritoryAndSlug %s rejeita, nao 404 falso", async (_name, data) => {
    mocks.maybeSingle.mockResolvedValueOnce({ data, error: null });
    await expect(territory()).rejects.toThrow(/incomplet/i);
  });

  it("resolveByTerritoryAndSlug outro territorio provado continua null (404 legitimo)", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({
      data: { ...complete, location: { geographic_path: "/br/ba/salvador/barra" } },
      error: null,
    });
    await expect(territory()).resolves.toBeNull();
  });

  it("resolveByTerritoryAndSlug sem linha continua null provado", async () => {
    mocks.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    await expect(territory()).resolves.toBeNull();
  });
});
