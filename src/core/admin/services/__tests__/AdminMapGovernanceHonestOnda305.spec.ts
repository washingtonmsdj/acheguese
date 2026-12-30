import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listLocations: vi.fn(),
  fetchTerritoryTree: vi.fn(),
  points: {} as Record<string, unknown[]>,
  pointError: null as { status: string; from: number } | null,
  pointNull: false,
  ranges: [] as Array<{ status: string; from: number; to: number }>,
}));

vi.mock("@/core/territorial", () => ({
  TerritorialManagementService: {
    updateMetadataFlag: vi.fn(),
    fetchTerritoryTree: (...args: unknown[]) => mocks.fetchTerritoryTree(...args),
  },
}));

vi.mock("@/core/location", () => ({
  locationAdminService: {
    listLocations: (...args: unknown[]) => mocks.listLocations(...args),
    getLocationById: vi.fn(),
    updateLocation: vi.fn(),
  },
  locationGeocodingService: { geocode: vi.fn() },
}));

vi.mock("@/core/maps", () => ({
  DEFAULT_CAMERA: { center: [-43.2, -22.9], zoom: 11 },
  DEFAULT_TILE_STYLE: { styleUrl: "https://tile.example.com/style" },
  MAP_PRODUCT_SURFACES: [],
  MAP_RUNTIME_LAYER_KEYS: [],
}));

vi.mock("@/core/maps/config/markerConfig", () => ({
  getLayerConfig: () => ({ label: "Layer" }),
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

// Fake PostgREST: sem .range() cortaria em 1000 sem erro; com range devolve
// a fatia na ordem declarada (id).
vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      let status = "";
      const builder = {
        select: () => builder,
        eq: (_column: string, value: string) => {
          status = value;
          return builder;
        },
        order: () => builder,
        range: (from: number, to: number) => {
          mocks.ranges.push({ status, from, to });
          if (mocks.pointError?.status === status && mocks.pointError.from === from) {
            return Promise.resolve({ data: null, error: { message: "falha leitura pontos" } });
          }
          if (mocks.pointNull) return Promise.resolve({ data: null, error: null });
          const rows = [...(mocks.points[status] ?? [])].sort((a, b) =>
            String((a as { id: string }).id).localeCompare(String((b as { id: string }).id)),
          );
          return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
        },
      };
      return builder;
    },
  },
}));

import { adminMapGovernanceService } from "../AdminMapGovernanceService";

const location = (id: string, metadata: Record<string, unknown>) => ({
  id,
  name: id,
  type: "city",
  status: "active",
  geographic_path: `br/${id}`,
  metadata,
});

const group = (id: string, memberCount?: number) => ({
  id,
  name: id,
  status: "active",
  is_selector_active: true,
  is_navigable: true,
  member_count: memberCount,
  anchor_city_name: null,
});

const point = (id: string, category = "praia", latitude: number | null = -12.9, longitude: number | null = -38.5) => ({
  id,
  category,
  latitude,
  longitude,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.points = { published: [], draft: [], archived: [] };
  mocks.pointError = null;
  mocks.pointNull = false;
  mocks.ranges = [];
  mocks.listLocations.mockResolvedValue([]);
  mocks.fetchTerritoryTree.mockResolvedValue({ locations: [], groups: [] });
});

describe("AdminMapGovernanceService.getSnapshot honesto (onda 305)", () => {
  it("falha nas locations rejeita, nao devolve snapshot zerado", async () => {
    mocks.listLocations.mockRejectedValue(new Error("rede caiu"));
    await expect(adminMapGovernanceService.getSnapshot()).rejects.toThrow("rede caiu");
  });

  it("falha nos pontos turisticos rejeita, nao vira lista vazia parcial", async () => {
    mocks.points.published = [point("p1")];
    mocks.pointError = { status: "draft", from: 0 };
    await expect(adminMapGovernanceService.getSnapshot()).rejects.toThrow("falha leitura pontos");
  });

  it("payload nulo sem erro rejeita (desconhecido nao e vazio)", async () => {
    mocks.pointNull = true;
    await expect(adminMapGovernanceService.getSnapshot()).rejects.toThrow(/payload nulo/);
  });

  it("le alem do teto de 1000 e nao corta categorias em 6", async () => {
    mocks.points.published = Array.from({ length: 1001 }, (_, i) =>
      point(`p${String(i).padStart(4, "0")}`, `cat-${i % 7}`),
    );
    mocks.points.draft = [point("d1", "praia", null, null)];

    const snapshot = await adminMapGovernanceService.getSnapshot();

    expect(snapshot.stats.touristPointsTotal).toBe(1002);
    expect(snapshot.stats.touristPointsMapped).toBe(1001);
    expect(snapshot.stats.touristPointsNonPublic).toBe(1);
    expect(snapshot.touristPointCategories).toHaveLength(7);
    expect(mocks.ranges).toContainEqual({ status: "published", from: 1000, to: 1999 });
  });

  it("erro na segunda pagina rejeita sem entregar parcial", async () => {
    mocks.points.published = Array.from({ length: 1001 }, (_, i) =>
      point(`p${String(i).padStart(4, "0")}`),
    );
    mocks.pointError = { status: "published", from: 1000 };
    await expect(adminMapGovernanceService.getSnapshot()).rejects.toThrow("falha leitura pontos");
  });

  it("coordenada invalida de location nao conta como mapeada e gera hotspot", async () => {
    mocks.listLocations.mockResolvedValue([
      location("ok", { center_latitude: -12.9, center_longitude: -38.5 }),
      location("texto", { center_latitude: "-12.9", center_longitude: -38.5 }),
      location("fora", { center_latitude: 999, center_longitude: -38.5 }),
    ]);

    const snapshot = await adminMapGovernanceService.getSnapshot();

    expect(snapshot.stats.mappedLocations).toBe(1);
    const missing = snapshot.hotspots
      .filter((h) => h.issue === "missing_coordinates")
      .map((h) => h.entityId)
      .sort();
    expect(missing).toEqual(["fora", "texto"]);
  });

  it("ponto turistico malformado rejeita em vez de contar inventado", async () => {
    mocks.points.published = [point("p1", "praia", 999, -38.5)];
    await expect(adminMapGovernanceService.getSnapshot()).rejects.toThrow(/payload invalido/);
  });

  it("member_count ausente nao e grupo sem membros; zero medido e", async () => {
    mocks.fetchTerritoryTree.mockResolvedValue({
      locations: [],
      groups: [group("desconhecido"), group("vazio", 0), group("cheio", 3)],
    });

    const snapshot = await adminMapGovernanceService.getSnapshot();

    const empty = snapshot.hotspots
      .filter((h) => h.issue === "group_without_members")
      .map((h) => h.entityId);
    expect(empty).toEqual(["vazio"]);
  });

  it("vazio confirmado continua zero legitimo", async () => {
    const snapshot = await adminMapGovernanceService.getSnapshot();
    expect(snapshot.stats.totalLocations).toBe(0);
    expect(snapshot.stats.touristPointsTotal).toBe(0);
    expect(snapshot.coverage).toHaveLength(5);
    expect(snapshot.hotspots).toEqual([]);
  });
});
