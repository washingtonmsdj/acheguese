import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import type { NearbyBusiness } from "../../domain/types";
import { NearbyQuickRoutes } from "../NearbyQuickRoutes";

function business(index: number): NearbyBusiness {
  return {
    id: `business-${index}`,
    name: `Empresa ${index}`,
    category: "restaurante",
    distanceMeters: 100 * index,
    latitude: -13.003,
    longitude: -38.458,
    canonicalUrl: `/empresas/empresa-${index}`,
    rating: 4.5,
    verified: false,
  };
}

function renderRoutes(count: number) {
  return render(
    <MemoryRouter>
      <NearbyQuickRoutes
        businesses={Array.from({ length: count }, (_, index) =>
          business(index + 1),
        )}
      />
    </MemoryRouter>,
  );
}

describe("NearbyQuickRoutes", () => {
  it("sinaliza o corte em relação à lista recebida, sem inventar total", () => {
    renderRoutes(6);
    expect(
      screen.getByText(
        "Atalhos para os primeiros 4 de 6 resultados exibidos.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Empresa 4")).toBeInTheDocument();
    expect(screen.queryByText("Empresa 5")).not.toBeInTheDocument();
  });

  it("lista dentro do limite não anuncia truncamento", () => {
    renderRoutes(3);
    expect(
      screen.getByText("Atalhos para os primeiros resultados."),
    ).toBeInTheDocument();
    expect(screen.getByText("Empresa 3")).toBeInTheDocument();
  });
});
