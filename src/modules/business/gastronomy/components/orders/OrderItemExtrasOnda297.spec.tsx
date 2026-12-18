import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { OrderItemExtras } from "./OrderItemExtras";
import type { OrderItemAddon } from "../../services/OrderService";

function addon(overrides: Partial<OrderItemAddon>): OrderItemAddon {
  return {
    id: "item-1:addon:0",
    order_item_id: "item-1",
    addon_id: "addon-1",
    addon_name: "Bacon extra",
    addon_price: 6,
    quantity: 2,
    created_at: "2026-12-18T12:00:00.000Z",
    ...overrides,
  };
}

describe("OrderItemExtras onda297a", () => {
  it("mostra variação e adicional provado com quantidade e valor cobrado", () => {
    render(
      <OrderItemExtras
        item={{ variation_name: "Grande", addons: [addon({})] }}
      />,
    );

    expect(screen.getByText("Grande")).toBeTruthy();
    expect(screen.getByText(/2 × Bacon extra/)).toBeTruthy();
    expect(screen.getByText(/12,00/)).toBeTruthy();
  });

  it("adicional sem preço/quantidade provados mostra só o nome, sem inventar valor", () => {
    const { container } = render(
      <OrderItemExtras
        item={{
          variation_name: null,
          addons: [addon({ addon_price: null, quantity: null })],
        }}
      />,
    );

    expect(screen.getByText("+ Bacon extra")).toBeTruthy();
    expect(container.textContent).not.toMatch(/R\$|0,00|1 ×/);
  });

  it("sem variação nem adicionais não renderiza nada", () => {
    const { container } = render(
      <OrderItemExtras item={{ variation_name: null, addons: [] }} />,
    );

    expect(container.firstChild).toBeNull();
  });
});
