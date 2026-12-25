import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  getBusinessDataIdByProfileId: vi.fn(),
  findByPath: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("../BusinessService", () => ({
  BusinessService: {
    getBusinessDataIdByProfileId: mocks.getBusinessDataIdByProfileId,
    toBusinessReadModel: vi.fn((record: unknown) => record),
  },
}));
vi.mock("@/core/location/repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({ findByPath: mocks.findByPath }),
}));
vi.mock("@/core/location/utils", () => ({
  applyTerritoryFilter: vi.fn(),
}));
vi.mock("@/core/location/utils/resolveLocationDescendants", () => ({
  resolveLocationDescendants: vi.fn(),
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

import {
  getGastronomyBusiness,
  getGastronomyBusinessByTerritorySlug,
  getGastronomyProfile,
} from "../gastronomy.queries";

const VALID_ID = "00000000-0000-4000-8000-000000000001";
const OUTAGE = { message: "PostgREST unavailable" };

function queryReturning(result: { data: unknown; error: unknown }) {
  const query: Record<string, ReturnType<typeof vi.fn>> = {};
  for (const key of ["select", "eq", "in", "or", "order", "range"]) {
    query[key] = vi.fn(() => query);
  }
  query.maybeSingle = vi.fn().mockResolvedValue(result);
  return query;
}

describe("onda 306A — detalhe publico: erro != nao encontrado", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getBusinessDataIdByProfileId.mockResolvedValue(VALID_ID);
  });

  it("slug territorial: erro ao resolver o territorio propaga, ausencia real e null", async () => {
    mocks.findByPath.mockRejectedValue(new Error("PostgREST unavailable"));
    await expect(
      getGastronomyBusinessByTerritorySlug({
        state: "ba",
        city: "salvador",
        district: "barra",
        slug: "pizzaria-teste",
      }),
    ).rejects.toThrow("PostgREST unavailable");

    mocks.findByPath.mockResolvedValue(null);
    await expect(
      getGastronomyBusinessByTerritorySlug({
        state: "ba",
        city: "salvador",
        district: "barra",
        slug: "pizzaria-teste",
      }),
    ).resolves.toBeNull();
  });

  it("slug territorial: erro ao ler o negocio propaga", async () => {
    mocks.findByPath.mockResolvedValue({
      id: "loc-1",
      geographic_path: "/br/ba/salvador/barra",
    });
    mocks.from.mockReturnValue(queryReturning({ data: null, error: OUTAGE }));
    await expect(
      getGastronomyBusinessByTerritorySlug({
        state: "ba",
        city: "salvador",
        district: "barra",
        slug: "pizzaria-teste",
      }),
    ).rejects.toThrow("PostgREST unavailable");
  });

  it("por slug/id: erro de leitura propaga em vez de virar nao encontrado", async () => {
    mocks.from.mockReturnValue(queryReturning({ data: null, error: OUTAGE }));
    await expect(getGastronomyBusiness("pizzaria-teste")).rejects.toThrow(
      "PostgREST unavailable",
    );

    mocks.from.mockReturnValue(queryReturning({ data: null, error: null }));
    await expect(getGastronomyBusiness("pizzaria-teste")).resolves.toBeNull();
  });

  it("perfil gastronomico: erro de leitura propaga, ausencia real e null", async () => {
    mocks.from.mockReturnValue(queryReturning({ data: null, error: OUTAGE }));
    await expect(getGastronomyProfile(VALID_ID)).rejects.toThrow(
      "PostgREST unavailable",
    );

    mocks.from.mockReturnValue(queryReturning({ data: null, error: null }));
    await expect(getGastronomyProfile(VALID_ID)).resolves.toBeNull();
  });
});
