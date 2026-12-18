import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  locations: { data: undefined as unknown, isLoading: false, isError: false, refetch: vi.fn() },
  metadata: { data: [] as unknown },
  navigate: vi.fn(),
  setSelectedCity: vi.fn(),
}));

vi.mock("react-router-dom", () => ({
  useNavigate: () => state.navigate,
  useLocation: () => ({ pathname: "/ba/salvador" }),
}));
vi.mock("@/core/location/hooks/useLocations", () => ({
  useLocations: () => state.locations,
}));
vi.mock("@/core/location/hooks/usePublicBrowsingCity", () => ({
  usePublicBrowsingCity: () => ({
    active: { state: "ba", city: "salvador" },
    setSelectedCity: state.setSelectedCity,
  }),
}));
vi.mock("@/core/city/hooks/useCityMetadataList", () => ({
  useCityMetadataList: () => state.metadata,
}));
vi.mock("@/core/city/services/CityService", () => ({
  resolveFallbackCityStatus: () => "active",
}));
vi.mock("@/shared/components/ui/popover", () => ({
  Popover: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PopoverTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PopoverContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/shared/components/ui/button", () => ({
  Button: (props: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props} />,
}));
vi.mock("@/shared/components/ui/input", () => ({
  Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
}));

import { PublicCitySelector } from "./PublicCitySelector";

const salvador = {
  id: "city-ssa", name: "Salvador", type: "city", status: "active",
  geographic_path: "/br/ba/salvador",
};

function setup(data: unknown, extra: Partial<typeof state.locations> = {}, metadata: unknown = []) {
  state.locations = { data, isLoading: false, isError: false, refetch: vi.fn(), ...extra };
  state.metadata = { data: metadata };
  state.navigate.mockClear();
  state.setSelectedCity.mockClear();
  render(<PublicCitySelector />);
}

describe("PublicCitySelector fail-closed (onda 339B)", () => {
  it("erro de leitura não é lista vazia: alerta + tentar novamente", () => {
    setup(undefined, { isError: true });
    expect(screen.getByRole("alert")).toHaveTextContent(/não foi possível carregar as cidades/i);
    fireEvent.click(screen.getByRole("button", { name: /tentar novamente/i }));
    expect(state.locations.refetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/nenhuma cidade/i)).not.toBeInTheDocument();
  });

  it("carga e vazio comprovado são estados distintos", () => {
    setup(undefined, { isLoading: true });
    expect(screen.getByText(/carregando cidades/i)).toBeInTheDocument();
  });

  it("vazio comprovado é honesto, sem alerta de erro", () => {
    setup([]);
    expect(screen.getByText(/nenhuma cidade disponível/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("payload não-array é erro, não vazio", () => {
    setup({ rows: [salvador] });
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("Salvador")).not.toBeInTheDocument();
  });

  it("cidade malformada não quebra nem navega para undefined", () => {
    setup([
      salvador,
      { id: "x1", name: "Sem Path", type: "city", status: "active", geographic_path: null },
      { id: "x2", name: "UF Falsa", type: "city", status: "active", geographic_path: "/br/xx/falsa" },
      { id: "x3", name: "Curta", type: "city", status: "active", geographic_path: "/br/ba" },
      { id: "x4", name: "  ", type: "city", status: "active", geographic_path: "/br/ba/branco" },
      { id: "x5", name: "Bairro", type: "district", status: "active", geographic_path: "/br/ba/salvador/pituba" },
      null,
      "lixo",
    ], {}, [{ state: null, city: 42 }, null]);
    expect(screen.getAllByText("Salvador").length).toBeGreaterThan(0);
    for (const n of ["Sem Path", "UF Falsa", "Curta", "Bairro"]) {
      expect(screen.queryByText(n)).not.toBeInTheDocument();
    }
    fireEvent.click(screen.getAllByText("Salvador").at(-1)!);
    expect(state.setSelectedCity).toHaveBeenCalledWith("ba", "salvador");
    expect(state.navigate).toHaveBeenCalledWith("/ba/salvador");
  });

  it("duplicata ambígua do mesmo território não escolhe a primeira", () => {
    setup([
      salvador,
      { ...salvador, id: "city-ssa-2", name: "Salvador Clone" },
      { id: "city-sp", name: "São Paulo", type: "city", status: "active", geographic_path: "/br/sp/sao-paulo" },
    ]);
    expect(screen.queryByText("Salvador Clone")).not.toBeInTheDocument();
    expect(screen.getByText("São Paulo")).toBeInTheDocument();
    // rótulo atual não afirma a cidade ambígua: cai para o slug ativo
    expect(screen.queryByText("Salvador")).not.toBeInTheDocument();
  });

  it("busca sem match é distinta de vazio/erro", () => {
    setup([salvador]);
    fireEvent.change(screen.getByPlaceholderText(/buscar cidade/i), { target: { value: "xyzabc" } });
    expect(screen.getByText(/nenhuma cidade encontrada/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
