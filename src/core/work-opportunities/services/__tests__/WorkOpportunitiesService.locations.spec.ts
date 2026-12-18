import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Nomes territoriais delegados ao owner core/location (SSOT): a leitura
 * direta com generico aninhado (.from<Pick<Row, "id" | "name">>) escapava
 * do ratchet territorial ate a onda 26. Erro do owner degrada com warn
 * (enriquecimento), sem derrubar a lista.
 */
const repo = { findById: vi.fn(), findByIds: vi.fn() };
const supabaseFrom = vi.fn();
const payloads: Array<{ data: unknown; error: unknown }> = [];

function builder() {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "order", "limit"]) {
    chain[method] = () => chain;
  }
  chain.then = (
    resolve: (value: { data: unknown; error: unknown }) => unknown,
  ) => resolve(payloads.shift() ?? { data: [], error: null });
  return chain;
}

vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => repo,
}));
vi.mock("@/integrations/supabase", () => ({
  supabase: { from: (...args: unknown[]) => supabaseFrom(...args) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: {},
}));
vi.mock("@/core/posts/services", () => ({ postService: {} }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {},
}));
vi.mock("@/core/professional/services/ProfessionalUrlService", () => ({
  ProfessionalUrlService: {},
}));

import { workOpportunitiesService } from "../WorkOpportunitiesService";

const row = {
  id: "opp-1",
  professional_id: "prof-1",
  professional_category: "eletricista",
  headline: "Instalo chuveiro",
  opportunity_type: "offering_work",
  urgency: "normal",
  status: "active",
  visibility: "public",
  availability_notes: null,
  territory_location_id: "loc-1",
  created_at: "2026-12-17T00:00:00Z",
  published_at: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  payloads.length = 0;
  supabaseFrom.mockImplementation(() => builder());
});

describe("listRecentOpportunitiesByAuthorProfile delega locations ao owner (SSOT)", () => {
  it("resolve nomes via findByIds e nao le a tabela direto", async () => {
    repo.findByIds.mockResolvedValue([
      { id: "loc-1", name: "Pituba" },
      { id: "loc-alheio", name: "Barra" },
    ]);
    payloads.push(
      { data: [row], error: null },
      { data: [{ id: "prof-1", professional_name: "Ana", service_category: null }], error: null },
    );

    const result =
      await workOpportunitiesService.listRecentOpportunitiesByAuthorProfile("author-1");

    expect(repo.findByIds).toHaveBeenCalledWith(["loc-1"]);
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");
    expect(result).toHaveLength(1);
    expect(result[0].territory_name).toBe("Pituba");
  });

  it("erro do owner degrada p/ nome null sem derrubar a lista", async () => {
    repo.findByIds.mockRejectedValue(new Error("57014"));
    payloads.push(
      { data: [row], error: null },
      { data: [], error: null },
    );

    const result =
      await workOpportunitiesService.listRecentOpportunitiesByAuthorProfile("author-1");

    expect(result).toHaveLength(1);
    expect(result[0].territory_name).toBeNull();
    expect(supabaseFrom).not.toHaveBeenCalledWith("locations");
  });
});
