import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  listCities: vi.fn(),
  getCityMetadataById: vi.fn(),
  updateCityMetadata: vi.fn(),
  listAllGroups: vi.fn(),
  territoryAdmin: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("@/core/territorial", () => ({
  territorialGroupService: { listAllGroups: mocks.listAllGroups },
}));
vi.mock("@/core/territorial/hooks/useTerritoryAIContentAdmin", () => ({
  useTerritoryAIContentAdmin: mocks.territoryAdmin,
}));

import { CityService, type CityMetadata } from "@/core/city/services/CityService";
import AdminCityMetadata from "./AdminCityMetadata";
import AdminTerritoryContent from "./AdminTerritoryContent";

const city: CityMetadata = {
  id: "salvador-ba",
  city: "Salvador",
  state: "BA",
  population: 2_400_000,
  districts_count: 170,
  active_businesses: 50_000,
  schools_count: 1_200,
  professionals_count: 8_000,
  bus_lines_count: 300,
  description: "Capital da Bahia.",
  founded_year: 1549,
  area_km2: 693.8,
  updated_at: "2026-12-17T00:00:00.000Z",
};

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("Admin city-metadata/territory-content: salvar nao apaga conteudo real", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.listAllGroups.mockReset().mockResolvedValue([
      { id: "g1", slug: "nordeste", name: "Nordeste", members: [] },
    ]);
    mocks.territoryAdmin.mockReset();
    vi.spyOn(CityService, "listCities").mockResolvedValue([city]);
    vi.spyOn(CityService, "updateCityMetadata").mockResolvedValue(undefined);
  });

  it("city-metadata: erro ao carregar bloqueia a edicao, sem formulario zerado", async () => {
    vi.spyOn(CityService, "getCityMetadataById").mockRejectedValue(
      new Error("boom"),
    );

    render(<AdminCityMetadata />, { wrapper });

    expect(
      await screen.findByRole("button", { name: /tentar novamente/i }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /salvar/i })).toBeNull();
    expect(screen.queryByLabelText(/populacao/i)).toBeNull();
    expect(CityService.updateCityMetadata).not.toHaveBeenCalled();
  });

  it("city-metadata: salvar envia so o campo alterado (merge parcial)", async () => {
    vi.spyOn(CityService, "getCityMetadataById").mockResolvedValue(city);

    render(<AdminCityMetadata />, { wrapper });

    const population = await screen.findByLabelText(/populacao/i);
    fireEvent.change(population, { target: { value: "2500000" } });
    fireEvent.click(screen.getByRole("button", { name: /salvar/i }));

    await waitFor(() =>
      expect(CityService.updateCityMetadata).toHaveBeenCalledWith(
        "salvador-ba",
        { population: 2_500_000 },
      ),
    );
  });

  it("territory-content: erro ao carregar bloqueia salvar/regenerar", async () => {
    mocks.territoryAdmin.mockReturnValue({
      content: undefined,
      isLoading: false,
      isError: true,
      error: new Error("boom"),
      refetch: vi.fn(),
      generateWithAI: { mutateAsync: vi.fn(), isPending: false },
      updateContent: { mutateAsync: vi.fn(), isPending: false },
    });

    render(<AdminTerritoryContent />, { wrapper });

    expect(
      await screen.findByRole("button", { name: /tentar novamente/i }),
    ).toBeTruthy();
    // Fusão 276+281: erro mostra banner+retry e bloqueia salvar/regenerar
    // (botões presentes, porém desabilitados — nunca salvam sobre o real).
    expect(screen.getByRole("button", { name: /^salvar$/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /regenerar/i })).toBeDisabled();
  });
});
