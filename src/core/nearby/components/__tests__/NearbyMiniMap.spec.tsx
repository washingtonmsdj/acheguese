import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { NearbyMiniMap } from "../NearbyMiniMap";

vi.mock("@/core/maps", () => ({
  mapEntityProjection: {
    projectBusiness: (business: { id: string }) =>
      business.id.includes("invalid")
        ? null
        : {
            id: business.id,
            type: "business",
          },
  },
}));

vi.mock("@/core/maps/components/v3/MapLibreAdapter", async () => {
  const React = await vi.importActual<typeof import("react")>("react");

  return {
    MapLibreAdapter: React.forwardRef(function MockMapLibreAdapter(
      {
        markers = [],
        onMarkerClick,
      }: {
        markers?: Array<{ id: string }>;
        onMarkerClick?: (id: string) => void;
      },
      _ref,
    ) {
      return (
        <div>
          {markers.map((marker) => (
            <button
              key={marker.id}
              type="button"
              onClick={() => onMarkerClick?.(marker.id)}
            >
              {"Abrir empresa " + marker.id}
            </button>
          ))}
        </div>
      );
    }),
  };
});

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}</output>;
}

describe("NearbyMiniMap", () => {
  it("opens a business marker through its canonical Business URL", () => {
    render(
      <MemoryRouter initialEntries={["/ba/salvador/pituba/perto-de-mim"]}>
        <NearbyMiniMap
          userLocation={{ latitude: -13.003, longitude: -38.458 }}
          businesses={[
            {
              id: "business-1",
              name: "Pizzaria Central",
              category: "restaurant",
              distanceMeters: 120,
              latitude: -13.004,
              longitude: -38.459,
              canonicalUrl:
                "/ba/salvador/pituba/empresas/pizzaria-central",
              rating: 4.8,
              verified: true,
            },
          ]}
          radiusKm={5}
          showProximity
        />
        <LocationProbe />
      </MemoryRouter>,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Abrir empresa business-1" }),
    );

    expect(screen.getByTestId("location")).toHaveTextContent(
      "/ba/salvador/pituba/empresas/pizzaria-central",
    );
  });

  function business(index: number, id = `business-${index}`) {
    return {
      id,
      name: `Empresa ${index}`,
      category: "restaurant",
      distanceMeters: 100 * index,
      latitude: -13.004,
      longitude: -38.459,
      canonicalUrl: `/empresas/empresa-${index}`,
      rating: 4.5,
      verified: false,
    };
  }

  function renderMap(businesses: ReturnType<typeof business>[]) {
    return render(
      <MemoryRouter>
        <NearbyMiniMap
          userLocation={{ latitude: -13.003, longitude: -38.458 }}
          businesses={businesses}
          radiusKm={5}
          showProximity
        />
      </MemoryRouter>,
    );
  }

  it("centro fora da faixa WGS84 não vira mapa; estado honesto", () => {
    render(
      <MemoryRouter>
        <NearbyMiniMap
          userLocation={{ latitude: 999, longitude: -38.458 }}
          businesses={[]}
          radiusKm={5}
          showProximity
        />
      </MemoryRouter>,
    );

    expect(
      screen.getByText("Ative a localização para ver o mapa"),
    ).toBeInTheDocument();
  });

  it("empresa com canonicalUrl externa não vira marcador clicável", () => {
    render(
      <MemoryRouter>
        <NearbyMiniMap
          userLocation={{ latitude: -13.003, longitude: -38.458 }}
          businesses={[
            {
              id: "business-evil",
              name: "Loja Externa",
              category: "restaurant",
              distanceMeters: 120,
              latitude: -13.004,
              longitude: -38.459,
              canonicalUrl: "//evil.example/ba/salvador",
              rating: 4.8,
              verified: true,
            },
          ]}
          radiusKm={5}
          showProximity
        />
      </MemoryRouter>,
    );

    expect(
      screen.queryByRole("button", { name: "Abrir empresa business-evil" }),
    ).not.toBeInTheDocument();
  });

  it("sinaliza o teto de marcadores sem inventar total além do recebido", () => {
    renderMap(
      Array.from({ length: 35 }, (_, index) => business(index + 1)),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Mostrando 30 de 35 empresas neste mapa.",
    );
    expect(
      screen.getByRole("button", { name: "Abrir empresa business-30" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Abrir empresa business-31" }),
    ).not.toBeInTheDocument();
  });

  it("sinaliza empresa descartada pela projeção", () => {
    renderMap([business(1), business(2, "business-invalid")]);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Mostrando 1 de 2 empresas neste mapa.",
    );
  });

  it("mapa completo não anuncia truncamento", () => {
    renderMap([business(1), business(2)]);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
