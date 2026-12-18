import { render, screen } from "@testing-library/react";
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

function area(
  id: string,
  coverageType: string,
  radiusKm: number | null,
  locationName: string,
) {
  return {
    coverage: {
      id,
      coverage_type: coverageType,
      location_id: `loc-${id}`,
      radius_km: radiusKm,
    },
    location_name: locationName,
  };
}

function renderSettings() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <BusinessCoverageSettings businessDataId="empresa-a" locationId="loc-main" />
    </QueryClientProvider>,
  );
}

describe("BusinessCoverageSettings — rótulo da área só afirma o provado (onda 343A)", () => {
  beforeEach(() => {
    coverageState.areas = [];
  });

  it("tipo desconhecido não vira 'Bairro' inventado", () => {
    coverageState.areas = [area("1", "state", null, "Bahia")];
    renderSettings();

    expect(screen.getByText("Tipo de cobertura não reconhecido")).toBeInTheDocument();
    expect(screen.queryByText("Bairro")).not.toBeInTheDocument();
  });

  it("raio fora do contrato 1–100 ou ausente não é exibido cru", () => {
    coverageState.areas = [
      area("1", "radius", 150, "Centro"),
      area("2", "radius", null, "Pituba"),
      area("3", "radius", -5, "Barra"),
    ];
    renderSettings();

    expect(screen.getAllByText("Raio de cobertura inválido")).toHaveLength(3);
    expect(screen.queryByText(/Raio de (150|null|-5) km/)).not.toBeInTheDocument();
  });

  it("território sem nome não vira linha em branco nem aria-label vazio", () => {
    coverageState.areas = [area("1", "district", null, "   ")];
    renderSettings();

    expect(screen.getByText("Território não informado")).toBeInTheDocument();
    expect(screen.getByText("Bairro")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Remover cobertura de Território não informado",
      }),
    ).toBeInTheDocument();
  });

  it("áreas válidas mantêm os rótulos provados", () => {
    coverageState.areas = [
      area("1", "radius", 12, "Centro"),
      area("2", "city", null, "Salvador"),
      area("3", "district", null, "Pituba"),
    ];
    renderSettings();

    expect(screen.getByText("Raio de 12 km")).toBeInTheDocument();
    expect(screen.getByText("Cidade inteira")).toBeInTheDocument();
    expect(screen.getByText("Bairro")).toBeInTheDocument();
  });
});
