import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Business } from "../../sections/types";
import { BusinessCard } from "./BusinessCard";
import { TopBusinessCard } from "./TopBusinessCard";

function business(): Business {
  return {
    id: "b1",
    business_data_id: "bd1",
    name: "Padaria Central",
    category: "Padaria",
    rating: 0,
    reviews: 0,
    distance: "N/A",
    walkTime: "N/A",
    description: "",
    tags: [],
    premium: false,
    isOpen: false,
    neighborRecs: 0,
    favoritesCount: 0,
    lastVisit: "",
    coords: { lat: 0, lng: 0 },
  };
}

describe("cards públicos: favorito desconhecido ≠ não salvo (onda 314A)", () => {
  it("BusinessCard com isSaved=null não afirma 'Adicionar aos favoritos' nem aria-pressed=false", () => {
    render(
      <BusinessCard
        business={business()}
        onClick={vi.fn()}
        onToggleSave={vi.fn()}
        isSaved={null}
      />,
    );
    expect(screen.queryByRole("button", { name: "Adicionar aos favoritos" })).toBeNull();
    const button = screen.getByRole("button", { name: /favorito indisponível/i });
    expect(button.getAttribute("aria-pressed")).toBeNull();
  });

  it("TopBusinessCard com isSaved=null não afirma 'Adicionar aos favoritos' nem aria-pressed=false", () => {
    render(
      <TopBusinessCard
        highlight={{
          business: business(),
          label: "Destaque",
          description: "x",
          tone: "teal",
        }}
        onClick={vi.fn()}
        onToggleSave={vi.fn()}
        isSaved={null}
      />,
    );
    expect(screen.queryByRole("button", { name: "Adicionar aos favoritos" })).toBeNull();
    const button = screen.getByRole("button", { name: /favorito indisponível/i });
    expect(button.getAttribute("aria-pressed")).toBeNull();
  });

  it("estado provado continua exato: true=remover/pressed, false=adicionar/não-pressed", () => {
    const { rerender } = render(
      <BusinessCard
        business={business()}
        onClick={vi.fn()}
        onToggleSave={vi.fn()}
        isSaved
      />,
    );
    expect(
      screen
        .getByRole("button", { name: "Remover dos favoritos" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    rerender(
      <BusinessCard
        business={business()}
        onClick={vi.fn()}
        onToggleSave={vi.fn()}
        isSaved={false}
      />,
    );
    expect(
      screen
        .getByRole("button", { name: "Adicionar aos favoritos" })
        .getAttribute("aria-pressed"),
    ).toBe("false");
  });
});
