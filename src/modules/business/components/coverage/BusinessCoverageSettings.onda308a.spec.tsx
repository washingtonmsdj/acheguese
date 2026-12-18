import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BusinessCoverageSettings } from "./BusinessCoverageSettings";

const coverageState = vi.hoisted(() => ({
  areas: [] as Array<{
    coverage: {
      id: string;
      coverage_type: string;
      location_id: string | null;
      radius_km: number | null;
    };
    location_name: string;
  }>,
}));

vi.mock("../../hooks/useBusinessCoverage", () => ({
  businessCoverageQueryKeys: { all: ["business", "coverage"] as const },
  useBusinessCoverage: () => ({
    coverageAreas: coverageState.areas,
    isLoading: false,
    isError: false,
  }),
}));

vi.mock("../../services", () => ({
  businessCoverageService: {
    setBusinessCoverage: vi.fn(),
    removeBusinessCoverage: vi.fn(),
  },
}));

vi.mock("@/shared/hooks/useConfirmActionDialog", () => ({
  useConfirmActionDialog: () => ({
    confirm: vi.fn(async () => true),
    ConfirmDialog: () => null,
  }),
}));

function radiusArea(radiusKm: number, locationId = "loc-1") {
  return {
    coverage: {
      id: `cov-${radiusKm}`,
      coverage_type: "radius",
      location_id: locationId,
      radius_km: radiusKm,
    },
    location_name: "Centro",
  };
}

function renderSettings(businessDataId: string, locationId: string | null = "loc-1") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const element = (id: string, loc: string | null) => (
    <QueryClientProvider client={queryClient}>
      <BusinessCoverageSettings businessDataId={id} locationId={loc} />
    </QueryClientProvider>
  );
  const view = render(element(businessDataId, locationId));
  return {
    ...view,
    rerenderSettings: (id: string, loc: string | null = "loc-1") =>
      view.rerender(element(id, loc)),
  };
}

describe("BusinessCoverageSettings — raio não vaza entre empresas (onda 308A)", () => {
  beforeEach(() => {
    coverageState.areas = [];
  });

  it("empresa sem raio salvo não herda o raio da empresa anterior", () => {
    coverageState.areas = [radiusArea(42)];
    const { rerenderSettings } = renderSettings("empresa-a");
    expect(screen.getByText("42 km")).toBeInTheDocument();

    // Troca de empresa sem remontar a tela (Central/Outlet sem key):
    // a empresa B não tem cobertura por raio configurada.
    coverageState.areas = [];
    rerenderSettings("empresa-b");

    expect(screen.queryByText("42 km")).not.toBeInTheDocument();
    expect(screen.getByText("10 km")).toBeInTheDocument();
  });

  it("empresa com raio salvo mostra o próprio raio ao trocar", () => {
    coverageState.areas = [radiusArea(42)];
    const { rerenderSettings } = renderSettings("empresa-a");
    expect(screen.getByText("42 km")).toBeInTheDocument();

    coverageState.areas = [radiusArea(25)];
    rerenderSettings("empresa-b");

    expect(screen.getByText("25 km")).toBeInTheDocument();
  });

  it("trocar o território principal não mantém o raio do território anterior", () => {
    coverageState.areas = [radiusArea(42, "loc-1")];
    const { rerenderSettings } = renderSettings("empresa-a", "loc-1");
    expect(screen.getByText("42 km")).toBeInTheDocument();

    coverageState.areas = [radiusArea(42, "loc-1")];
    rerenderSettings("empresa-a", "loc-2");

    expect(screen.queryByText("42 km")).not.toBeInTheDocument();
    expect(screen.getByText("10 km")).toBeInTheDocument();
  });

  it("edição não salva sobrevive a refetch das áreas da mesma empresa", () => {
    coverageState.areas = [radiusArea(42)];
    const { rerenderSettings } = renderSettings("empresa-a");
    expect(screen.getByText("42 km")).toBeInTheDocument();

    const slider = screen.getByRole("slider");
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(screen.getByText("43 km")).toBeInTheDocument();

    // Refetch devolve objetos novos com o mesmo raio salvo (42):
    // o rascunho do gestor não pode ser descartado em silêncio.
    coverageState.areas = [radiusArea(42)];
    rerenderSettings("empresa-a");

    expect(screen.getByText("43 km")).toBeInTheDocument();
  });

  it("raio salvo fora do contrato 1–100 não vira valor do slider", () => {
    coverageState.areas = [radiusArea(150)];
    renderSettings("empresa-a");

    expect(screen.queryByText("150 km")).not.toBeInTheDocument();
    expect(screen.getByText("10 km")).toBeInTheDocument();
  });
});
