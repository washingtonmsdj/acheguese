import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BusinessCatalogView } from "../BusinessCatalogPage";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";

const LONG_DESCRIPTION =
  "Kit completo com entrega em toda a região metropolitana, " +
  "instalação incluída, garantia estendida de dois anos e " +
  "primeira revisão gratuita agendada pelo WhatsApp da loja.";

const longItem: BusinessCatalogItem = {
  id: "p1",
  kind: "product",
  name: "Kit instalação",
  description: LONG_DESCRIPTION,
  price: 499,
  active: true,
  category: "Kits",
  image: null,
  createdAt: "2026-01-02T00:00:00.000Z",
};

const shortItem: BusinessCatalogItem = {
  id: "s1",
  kind: "service",
  name: "Revisão",
  description: "Revisão rápida.",
  price: null,
  active: true,
  category: "",
  image: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

function renderView(items: BusinessCatalogItem[]) {
  return render(
    <BusinessCatalogView
      showIdentity={false}
      business={{ name: "Loja Central" }}
      items={items}
      onSave={vi.fn(async () => {})}
      onRemove={vi.fn(async () => {})}
    />,
  );
}

describe("catálogo do gestor — descrição longa expansível (onda328a)", () => {
  it("descrição longa pode ser lida inteira sem abrir a edição", () => {
    renderView([longItem]);

    const toggle = screen.getByRole("button", {
      name: "Ver descrição completa de Kit instalação",
    });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(LONG_DESCRIPTION)).not.toHaveClass(
      "business-catalog__description--expanded",
    );

    fireEvent.click(toggle);

    expect(
      screen.getByRole("button", {
        name: "Mostrar menos da descrição de Kit instalação",
      }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(LONG_DESCRIPTION)).toHaveClass(
      "business-catalog__description--expanded",
    );
  });

  it("recolher volta ao estado cortado", () => {
    renderView([longItem]);

    fireEvent.click(
      screen.getByRole("button", {
        name: "Ver descrição completa de Kit instalação",
      }),
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Mostrar menos da descrição de Kit instalação",
      }),
    );

    expect(
      screen.getByRole("button", {
        name: "Ver descrição completa de Kit instalação",
      }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(LONG_DESCRIPTION)).not.toHaveClass(
      "business-catalog__description--expanded",
    );
  });

  it("descrição curta não ganha botão de expandir", () => {
    renderView([shortItem]);

    expect(screen.getByText("Revisão rápida.")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /descrição completa/ }),
    ).not.toBeInTheDocument();
  });
});
