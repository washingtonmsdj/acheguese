import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Business } from "../../sections/types";
import { BusinessCard } from "./BusinessCard";
import { TopBusinessCard } from "./TopBusinessCard";

function business(openState: Business["openState"]): Business {
  return {
    id: "b1",
    name: "Padaria Central",
    category: "Padaria",
    rating: 0,
    reviews: 0,
    distance: "N/A",
    walkTime: "N/A",
    description: "",
    tags: [],
    premium: false,
    isOpen: openState === "open",
    openState,
    neighborRecs: 0,
    favoritesCount: 0,
    lastVisit: "",
    coords: { lat: 0, lng: 0 },
  };
}

describe("cards públicos: horário desconhecido ≠ fechado (onda 301A)", () => {
  it("BusinessCard sem horário provado não afirma Fechado", () => {
    render(
      <BusinessCard
        business={business("unknown")}
        onClick={vi.fn()}
        onToggleSave={vi.fn()}
        isSaved={false}
      />,
    );
    expect(screen.getByText("Horário não informado")).toBeTruthy();
    expect(screen.queryByText("Fechado")).toBeNull();
  });

  it("TopBusinessCard sem horário provado não afirma Fechado", () => {
    render(
      <TopBusinessCard
        highlight={{
          business: business("unknown"),
          label: "Destaque",
          description: "x",
          tone: "teal",
        }}
        onClick={vi.fn()}
        onToggleSave={vi.fn()}
        isSaved={false}
      />,
    );
    expect(screen.getByText("Horário não informado")).toBeTruthy();
    expect(screen.queryByText("Fechado")).toBeNull();
  });

  it("fechado provado continua Fechado e aberto provado continua Aberto", () => {
    const { rerender } = render(
      <BusinessCard
        business={business("closed")}
        onClick={vi.fn()}
        onToggleSave={vi.fn()}
        isSaved={false}
      />,
    );
    expect(screen.getByText("Fechado")).toBeTruthy();
    rerender(
      <BusinessCard
        business={business("open")}
        onClick={vi.fn()}
        onToggleSave={vi.fn()}
        isSaved={false}
      />,
    );
    expect(screen.getByText("Aberto")).toBeTruthy();
  });
});
