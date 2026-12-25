import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useUserTerritory } from "./useUserTerritory";

const mocks = vi.hoisted(() => ({
  getPrimaryResidence: vi.fn(),
  getActiveProfile: vi.fn(),
  findById: vi.fn(),
  findChildren: vi.fn(),
  findBySlugWithinParent: vi.fn(),
}));

vi.mock("@/core/auth/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));
vi.mock("@/core/residence/services/ResidenceService", () => ({
  residenceService: { getPrimaryResidence: mocks.getPrimaryResidence },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getActiveProfile: mocks.getActiveProfile },
}));
vi.mock("../repositories/createLocationRepository", () => ({
  createLocationRepository: () => ({
    findById: mocks.findById,
    findChildren: mocks.findChildren,
    findBySlugWithinParent: mocks.findBySlugWithinParent,
  }),
}));

const loc = (over: Record<string, unknown>) => ({
  id: "x",
  parent_id: null,
  type: "city",
  slug: "salvador",
  name: "Salvador",
  status: "active",
  ...over,
});
const state = loc({ id: "state-ba", type: "state", slug: "ba", name: "Bahia" });
const city = loc({ id: "city-1", parent_id: "state-ba" });
const district = (over: Record<string, unknown> = {}) =>
  loc({
    id: "district-1",
    parent_id: "city-1",
    type: "neighborhood",
    slug: "pituba",
    name: "Pituba",
    ...over,
  });

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

async function renderTerritory() {
  const view = renderHook(() => useUserTerritory(), { wrapper });
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  return view.result.current;
}

describe("useUserTerritory fail-closed (onda 318B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPrimaryResidence.mockResolvedValue({ location_id: "city-1" });
    mocks.getActiveProfile.mockResolvedValue({
      location_id: null,
      neighborhood: "Pituba",
    });
    mocks.findById.mockImplementation(async (id: string) =>
      id === "city-1" ? city : id === "state-ba" ? state : null,
    );
    mocks.findChildren.mockResolvedValue({ locations: [district()] });
    mocks.findBySlugWithinParent.mockResolvedValue(district());
  });

  it("bairro exato e ativo continua resolvendo com path canônico", async () => {
    const result = await renderTerritory();
    expect(result.homeDistrict).toEqual({
      id: "district-1",
      name: "Pituba",
      path: "/ba/salvador/pituba",
    });
    expect(result.homeCity?.path).toBe("/ba/salvador");
    expect(result.error).toBe(false);
  });

  it("hint parcial não inventa bairro (Barra ≠ Barra Velha/Nova Barra)", async () => {
    mocks.getActiveProfile.mockResolvedValue({
      location_id: null,
      neighborhood: "Barra",
    });
    mocks.findBySlugWithinParent.mockResolvedValue(null);
    mocks.findChildren.mockResolvedValue({
      locations: [
        district({ id: "d1", slug: "barra-velha", name: "Barra Velha" }),
        district({ id: "d2", slug: "nova-barra", name: "Nova Barra" }),
        district({ id: "d3", slug: "", name: "" }),
      ],
    });
    const result = await renderTerritory();
    expect(result.homeDistrict).toBeNull();
    expect(result.homeCity?.id).toBe("city-1");
  });

  it("bairro inativo achado por slug não vira bairro da casa", async () => {
    mocks.findBySlugWithinParent.mockResolvedValue(
      district({ status: "inactive" }),
    );
    mocks.findChildren.mockResolvedValue({ locations: [] });
    const result = await renderTerritory();
    expect(result.homeDistrict).toBeNull();
  });

  it("nome exato ambíguo não escolhe o primeiro", async () => {
    mocks.getActiveProfile.mockResolvedValue({
      location_id: null,
      neighborhood: "Centro",
    });
    mocks.findBySlugWithinParent.mockResolvedValue(null);
    mocks.findChildren.mockResolvedValue({
      locations: [
        district({ id: "d1", slug: "centro-a", name: "Centro" }),
        district({ id: "d2", slug: "centro-b", name: "Centro" }),
      ],
    });
    const result = await renderTerritory();
    expect(result.homeDistrict).toBeNull();
  });

  it("bairro não é pareado com cidade-irmã ativa diferente do pai", async () => {
    const inactiveCity = loc({
      id: "city-old",
      parent_id: "state-ba",
      status: "inactive",
    });
    const home = district({ parent_id: "city-old" });
    mocks.getPrimaryResidence.mockResolvedValue({ location_id: "district-1" });
    mocks.findById.mockImplementation(async (id: string) =>
      id === "district-1"
        ? home
        : id === "city-old"
          ? inactiveCity
          : id === "state-ba"
            ? state
            : null,
    );
    // Cidade-irmã ativa com mesmo slug; nenhum bairro exato nela.
    mocks.findChildren.mockImplementation(
      async (_parent: string, opts: { type: string }) =>
        opts.type === "city"
          ? { locations: [city] }
          : { locations: [] },
    );
    const result = await renderTerritory();
    expect(result.homeCity?.id).toBe("city-1");
    expect(result.homeDistrict).toBeNull();
  });

  it("erro de leitura não vira 'sem casa' silencioso", async () => {
    mocks.getPrimaryResidence.mockRejectedValue(new Error("db down"));
    mocks.getActiveProfile.mockResolvedValue(null);
    const result = await renderTerritory();
    expect(result.hasHome).toBe(false);
    expect(result.error).toBe(true);
  });
});
