import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const geocode = vi.hoisted(() => vi.fn());
vi.mock("@/core/location/services/LocationGeocodingService", () => ({
  locationGeocodingService: { geocode },
}));

import { MapSearchControl } from "./MapSearchControl";

const asProps = (value: Record<string, unknown>) =>
  value as unknown as Parameters<typeof MapSearchControl>[0];

const validResult = {
  providerPlaceId: "place-1",
  providerAddress: { street: "Rua Chile" },
  systemAddress: { neighborhood: "Centro", city: "Salvador" },
  displayAddress: "Rua Chile, Centro, Salvador - BA",
  coordinates: { latitude: -12.9714, longitude: -38.5014 },
};

function typeQuery(value: string) {
  fireEvent.change(screen.getByRole("combobox"), { target: { value } });
}

describe("MapSearchControl fail-closed (onda 331B)", () => {
  beforeEach(() => {
    geocode.mockReset();
  });

  it("geocoding válido: mostra resultado provado e seleciona a coordenada", async () => {
    geocode.mockResolvedValue([validResult]);
    const onResultSelect = vi.fn();
    render(
      <MapSearchControl
        type="geocoding"
        debounceMs={0}
        onResultSelect={onResultSelect}
      />,
    );
    typeQuery("Rua Chile");
    const option = await screen.findByRole("option", { name: /Rua Chile/ });
    fireEvent.click(option);
    expect(onResultSelect).toHaveBeenCalledWith(-12.9714, -38.5014);
  });

  it("erro do serviço é erro, nunca vazio silencioso", async () => {
    geocode.mockRejectedValue(new Error("provider fora do ar"));
    render(<MapSearchControl type="geocoding" debounceMs={0} />);
    typeQuery("Rua Chile");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Não foi possível buscar/,
    );
    expect(screen.queryByText(/Nenhum local encontrado/)).not.toBeInTheDocument();
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
  });

  it("vazio comprovado é distinto de erro", async () => {
    geocode.mockResolvedValue([]);
    render(<MapSearchControl type="geocoding" debounceMs={0} />);
    typeQuery("xyz inexistente");
    expect(await screen.findByText(/Nenhum local encontrado/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("coordenada não provada (999, 0,0, string) nunca vira opção nem flyTo", async () => {
    geocode.mockResolvedValue([
      { ...validResult, providerPlaceId: "a", coordinates: { latitude: 999, longitude: -38.5 } },
      { ...validResult, providerPlaceId: "b", coordinates: { latitude: 0, longitude: 0 } },
      { ...validResult, providerPlaceId: "c", coordinates: { latitude: "-12.97", longitude: -38.5 } },
      { ...validResult, providerPlaceId: "d", coordinates: { latitude: Number.NaN, longitude: -38.5 } },
    ]);
    const onResultSelect = vi.fn();
    render(
      <MapSearchControl
        type="geocoding"
        debounceMs={0}
        onResultSelect={onResultSelect}
      />,
    );
    typeQuery("Rua Chile");
    // Payload só com inválidos = falha de prova, não "nenhum endereço".
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(onResultSelect).not.toHaveBeenCalled();
  });

  it("payload malformado (não-array, sem endereço) é erro, não crash/vazio", async () => {
    geocode.mockResolvedValueOnce(null);
    const { rerender } = render(
      <MapSearchControl type="geocoding" debounceMs={0} />,
    );
    typeQuery("Rua Chile");
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    geocode.mockResolvedValue([{ coordinates: validResult.coordinates }]);
    rerender(<MapSearchControl type="geocoding" debounceMs={0} />);
    typeQuery("Rua Chile 2");
    await waitFor(() => expect(geocode).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
  });

  it("duplicado e inválido são descartados; válido único permanece", async () => {
    geocode.mockResolvedValue([
      validResult,
      validResult,
      { ...validResult, providerPlaceId: "x", coordinates: { latitude: 999, longitude: 0 } },
    ]);
    render(<MapSearchControl type="geocoding" debounceMs={0} />);
    typeQuery("Rua Chile");
    expect(await screen.findAllByRole("option")).toHaveLength(1);
  });

  it("type=both filtra entidades E geocodifica (não metade silenciosa)", async () => {
    geocode.mockResolvedValue([validResult]);
    const onSearch = vi.fn();
    render(
      <MapSearchControl
        type="both"
        debounceMs={0}
        onSearch={onSearch}
        entities={[{ title: "Farmácia Chile" }, { title: "Padaria" }]}
      />,
    );
    typeQuery("Chile");
    expect(await screen.findByRole("option", { name: /Rua Chile/ })).toBeInTheDocument();
    await waitFor(() => expect(onSearch).toHaveBeenCalledWith("Chile"));
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("resultado")).toBeInTheDocument();
  });

  it("type desconhecido é indisponível e não busca nada", async () => {
    const onSearch = vi.fn();
    render(
      <MapSearchControl
        {...asProps({ type: "admin", debounceMs: 0, onSearch })}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/indisponível/i);
    typeQuery("Chile");
    await waitFor(() => expect(geocode).not.toHaveBeenCalled());
    expect(onSearch).not.toHaveBeenCalled();
  });

  it("entityFilter que lança ou devolve não-array não derruba o mapa nem inventa contagem", () => {
    const { rerender } = render(
      <MapSearchControl
        type="entity-filter"
        debounceMs={0}
        entities={[{ title: "Farmácia" }]}
        entityFilter={() => {
          throw new Error("boom");
        }}
      />,
    );
    typeQuery("Farmácia");
    expect(screen.getByText(/contagem indisponível/i)).toBeInTheDocument();

    rerender(
      <MapSearchControl
        {...asProps({
          type: "entity-filter",
          debounceMs: 0,
          entities: "não-array",
          entityFilter: () => null,
        })}
      />,
    );
    expect(screen.getByText(/contagem indisponível/i)).toBeInTheDocument();
  });

  it("debounceMs inválido e callbacks não-função não quebram nem disparam busca fantasma", async () => {
    geocode.mockResolvedValue([validResult]);
    render(
      <MapSearchControl
        {...asProps({
          type: "geocoding",
          debounceMs: Number.NaN,
          placeholder: "   ",
          onSearch: "não-função",
          onResultSelect: 42,
        })}
      />,
    );
    expect(screen.getByRole("combobox")).toHaveAttribute(
      "placeholder",
      "Buscar...",
    );
    typeQuery("Rua Chile");
    // Default provado (300ms) em vez de NaN→imediato.
    expect(geocode).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("option", { name: /Rua Chile/ }, { timeout: 2000 }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: /Rua Chile/ }));
  });
});
