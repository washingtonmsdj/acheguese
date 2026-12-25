import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminCityMetadata from "./AdminCityMetadata";
import AdminHighlights from "./AdminHighlights";

const mocks = vi.hoisted(() => ({
  listCities: vi.fn(),
  getById: vi.fn(),
  updateCity: vi.fn(),
  territories: {} as Record<string, unknown>,
  highlights: {} as Record<string, unknown>,
}));

vi.mock("@/core/city/services/CityService", () => ({
  CityService: {
    listCities: mocks.listCities,
    getCityMetadataById: mocks.getById,
    updateCityMetadata: mocks.updateCity,
  },
}));

vi.mock("@/core/territorial/highlights/useTerritoryOptions", () => ({
  useTerritoryOptions: () => ({
    data: [],
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    ...mocks.territories,
  }),
}));

vi.mock("@/core/territorial/highlights/useHighlightsAdmin", () => ({
  useHighlightsAdmin: () => ({
    highlights: [],
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    create: { mutate: vi.fn(), isPending: false, error: null },
    update: { mutate: vi.fn(), isPending: false, error: null },
    setStatus: { mutate: vi.fn() },
    remove: { mutate: vi.fn() },
    reorder: { mutate: vi.fn() },
    ...mocks.highlights,
  }),
}));

vi.mock("@/modules/admin/pages/HighlightForm", () => ({
  HighlightForm: () => <div>form-destaque</div>,
}));

vi.mock("@/shared/hooks/useConfirmActionDialog", () => ({
  useConfirmActionDialog: () => ({ confirm: vi.fn(async () => true), ConfirmDialog: () => null }),
}));

const city = (id: string, name: string, population: number) => ({
  id, city: name, state: "ba", population, districts_count: 1,
  active_businesses: 2, schools_count: 3, professionals_count: 4,
  bus_lines_count: 5, description: `desc-${id}`, founded_year: 1900, area_km2: 10,
});

function renderCity() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AdminCityMetadata />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.territories = {};
  mocks.highlights = {};
});

describe("AdminCityMetadata — erro nao e vazio nem apaga real", () => {
  it("falha na lista mostra erro+retry, nao 'nenhuma cidade'", async () => {
    mocks.listCities.mockRejectedValue(new Error("Falha de rede"));
    renderCity();
    expect(await screen.findByRole("button", { name: /tentar novamente/i })).toBeTruthy();
    expect(screen.queryByText(/Nenhuma cidade cadastrada/)).toBeNull();
  });

  it("falha no detalhe bloqueia formulario (sem salvar zeros por cima)", async () => {
    mocks.listCities.mockResolvedValue([city("a", "Alfa", 100)]);
    mocks.getById.mockRejectedValue(new Error("Falha de rede"));
    renderCity();
    expect(await screen.findByRole("button", { name: /tentar novamente/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /salvar/i })).toBeNull();
    expect(mocks.updateCity).not.toHaveBeenCalled();
  });

  it("trocar de cidade remonta o form com os valores da nova cidade", async () => {
    const a = city("a", "Alfa", 100);
    const b = city("b", "Beta", 200);
    mocks.listCities.mockResolvedValue([a, b]);
    mocks.getById.mockImplementation(async (id: string) => (id === "a" ? a : b));
    renderCity();
    const pop = await screen.findByLabelText(/Populacao/);
    expect((pop as HTMLInputElement).value).toBe("100");
    fireEvent.change(screen.getByLabelText("Cidade"), { target: { value: "b" } });
    await waitFor(() =>
      expect((screen.getByLabelText(/Populacao/) as HTMLInputElement).value).toBe("200"),
    );
  });
});

describe("AdminHighlights — erro nao e vazio, sem botao morto", () => {
  it("falha ao carregar territorios mostra erro+retry e desabilita Novo destaque", () => {
    mocks.territories = { error: new Error("Falha de rede") };
    render(<AdminHighlights />);
    expect(screen.getByRole("button", { name: /tentar novamente/i })).toBeTruthy();
    expect(screen.queryByText(/Nenhum território disponível/)).toBeNull();
    expect((screen.getByRole("button", { name: /novo destaque/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("falha ao carregar destaques mostra erro+retry, nao lista vazia", () => {
    mocks.territories = {
      data: [{ ref_id: "t1", label: "Centro", type: "location" }],
    };
    mocks.highlights = { error: new Error("Falha de rede") };
    render(<AdminHighlights />);
    expect(screen.getByRole("button", { name: /tentar novamente/i })).toBeTruthy();
    expect(screen.queryByText(/Nenhum destaque para este território/)).toBeNull();
  });
});
