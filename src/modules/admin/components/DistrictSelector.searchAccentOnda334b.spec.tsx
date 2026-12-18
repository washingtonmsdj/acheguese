import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DistrictSelector } from "./DistrictSelector";

vi.mock("../hooks/useLocationOptions", () => ({
  useCities: () => ({
    data: [{ id: "city-1", name: "Salvador", slug: "salvador" }],
    isLoading: false,
  }),
  useDistricts: () => ({
    data: [
      { id: "d1", name: "São Cristóvão", slug: "sao-cristovao" },
      { id: "d2", name: "Conceição da Praia", slug: "conceicao-da-praia" },
      { id: "d3", name: "Barra", slug: "barra" },
    ],
    isLoading: false,
  }),
}));

function renderSelector() {
  render(
    <DistrictSelector
      anchorCityId="city-1"
      onAnchorCityChange={vi.fn()}
      selectedDistricts={[]}
      onDistrictsChange={vi.fn()}
    />,
  );
  return screen.getByPlaceholderText("Buscar bairro...");
}

describe("DistrictSelector — busca sem acento/multi-termo (onda 334B)", () => {
  it("acha bairro por termos fora de ordem e sem acento", () => {
    const input = renderSelector();
    fireEvent.change(input, { target: { value: "cristovao sao" } });
    expect(screen.getByText("São Cristóvão")).toBeTruthy();
    expect(screen.queryByText("Barra")).toBeNull();
  });

  it("acha por termo entre nome e slug", () => {
    const input = renderSelector();
    fireEvent.change(input, { target: { value: "praia conceicao" } });
    expect(screen.getByText("Conceição da Praia")).toBeTruthy();
  });

  it("termo impesquisável falha fechado, sem listar tudo", () => {
    const input = renderSelector();
    fireEvent.change(input, { target: { value: "%%%" } });
    expect(screen.queryByText("São Cristóvão")).toBeNull();
    expect(screen.queryByText("Barra")).toBeNull();
    expect(screen.getByText("Nenhum bairro encontrado com esse termo")).toBeTruthy();
  });

  it("sem termo lista todos", () => {
    renderSelector();
    expect(screen.getByText("São Cristóvão")).toBeTruthy();
    expect(screen.getByText("Barra")).toBeTruthy();
  });
});
