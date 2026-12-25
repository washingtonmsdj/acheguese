import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { GastronomyDetailHeroSection } from "../pages/GastronomyDetailHeroSection";
import { ServiceBar } from "../pages/GastronomyDetailNavigation";

function renderHero(
  business: { rating: number; total_reviews: number },
  profile: {
    delivery_enabled: boolean;
    delivery_time_min?: number | null;
    delivery_time_max?: number | null;
  },
) {
  return render(
    <GastronomyDetailHeroSection
      business={{ name: "Casa Verde", ...business }}
      profile={profile}
      openingStatus={null}
      neighborhoodName="Centro"
      cuisineLabel="Regional"
      isFavorited={false}
      onToggleFavorite={() => {}}
      onShare={() => {}}
      onBack={() => {}}
      isLoading={false}
    />,
  );
}

describe("sinais do detalhe público (onda 308A)", () => {
  it("sem avaliação não exibe nota 0.0 nem faixa de entrega inventada", () => {
    renderHero(
      { rating: 0, total_reviews: 0 },
      { delivery_enabled: true, delivery_time_min: null, delivery_time_max: null },
    );
    expect(screen.queryByText("0.0")).toBeNull();
    expect(screen.queryByText("(0)")).toBeNull();
    expect(screen.queryByText(/20-40 min/)).toBeNull();
    expect(screen.getByText("Casa Verde")).toBeTruthy();
  });

  it("nota e tempo provados continuam exibidos", () => {
    renderHero(
      { rating: 4.66, total_reviews: 12 },
      { delivery_enabled: true, delivery_time_min: 25, delivery_time_max: 45 },
    );
    expect(screen.getByText("4.7")).toBeTruthy();
    expect(screen.getByText("(12)")).toBeTruthy();
    expect(screen.getByText("25-45 min")).toBeTruthy();
  });

  it("tempo parcial provado não ganha o outro extremo inventado", () => {
    renderHero(
      { rating: Number.NaN, total_reviews: 3 },
      { delivery_enabled: true, delivery_time_max: 50 },
    );
    expect(screen.queryByText("NaN")).toBeNull();
    expect(screen.getByText("até 50 min")).toBeTruthy();
  });

  it("faixa invertida é omitida, não exibida como promessa", () => {
    renderHero(
      { rating: 5, total_reviews: 1 },
      { delivery_enabled: true, delivery_time_min: 60, delivery_time_max: 30 },
    );
    expect(screen.queryByText(/60-30 min/)).toBeNull();
  });

  it("ServiceBar sem modo provado não inventa 'No local' nem taxa zero", () => {
    const { container } = render(
      <ServiceBar
        profile={{
          delivery_enabled: false,
          takeout_enabled: false,
          dine_in_enabled: false,
          delivery_fee: null,
          minimum_order: null,
        }}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("ServiceBar com delivery sem taxa não afirma R$ 0,00", () => {
    render(
      <ServiceBar
        profile={{
          delivery_enabled: true,
          takeout_enabled: false,
          dine_in_enabled: false,
          delivery_fee: undefined,
        }}
      />,
    );
    expect(screen.getByText("Entrega")).toBeTruthy();
    expect(screen.queryByText(/Taxa:/)).toBeNull();
    expect(screen.queryByText(/R\$\s?0,00/)).toBeNull();
  });

  it("taxa zero provada e mínimo provado continuam exibidos", () => {
    render(
      <ServiceBar
        profile={{
          delivery_enabled: true,
          takeout_enabled: true,
          dine_in_enabled: false,
          delivery_fee: 0,
          minimum_order: 30,
        }}
      />,
    );
    expect(screen.getByText(/R\$\s?0,00/)).toBeTruthy();
    expect(screen.getByText(/R\$\s?30,00/)).toBeTruthy();
  });

  it("taxa NaN não derruba a barra nem vira valor", () => {
    render(
      <ServiceBar
        profile={{
          delivery_enabled: true,
          takeout_enabled: false,
          dine_in_enabled: true,
          delivery_fee: Number.NaN,
          minimum_order: Number.NaN,
        }}
      />,
    );
    expect(screen.getByText("No local")).toBeTruthy();
    expect(screen.queryByText(/Taxa:/)).toBeNull();
    expect(screen.queryByText(/Mín:/)).toBeNull();
  });
});
