import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CategoryList } from "../components/menu/CategoryList";
import type { MenuCategory } from "@/core/business/services/MenuService";

const category = (id: string, name: string, display_order: number): MenuCategory => ({
  id,
  menu_id: "menu-1",
  name,
  description: null,
  display_order,
  is_active: true,
  created_at: "2026-12-18T00:00:00.000Z",
  updated_at: "2026-12-18T00:00:00.000Z",
});

const categories = [
  category("a", "Entradas", 0),
  category("b", "Pratos", 1),
  category("c", "Sobremesas", 2),
];

function cardOf(name: string): HTMLElement {
  const card = screen.getByRole("heading", { name }).closest("[draggable]");
  if (!(card instanceof HTMLElement)) throw new Error(`card ${name} sem draggable`);
  return card;
}

function visibleOrder(): string[] {
  return screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent ?? "");
}

describe("CategoryList reorder (onda 286A)", () => {
  it("não persiste a cada dragover: ordem local move e o commit é único no dragEnd", () => {
    const onReorder = vi.fn();
    render(
      <CategoryList
        categories={categories}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onCreate={vi.fn()}
        onReorder={onReorder}
      />,
    );

    fireEvent.dragStart(cardOf("Entradas"));
    fireEvent.dragOver(cardOf("Pratos"));
    // Durante o arrasto nada foi persistido (sem mutation/toast intermediário)
    // e a lista já reflete a nova posição.
    expect(onReorder).not.toHaveBeenCalled();
    expect(visibleOrder()).toEqual(["Pratos", "Entradas", "Sobremesas"]);

    fireEvent.dragOver(cardOf("Sobremesas"));
    expect(onReorder).not.toHaveBeenCalled();
    expect(visibleOrder()).toEqual(["Pratos", "Sobremesas", "Entradas"]);

    fireEvent.dragEnd(cardOf("Entradas"));
    expect(onReorder).toHaveBeenCalledTimes(1);
    expect(onReorder).toHaveBeenCalledWith([
      { id: "b", display_order: 0 },
      { id: "c", display_order: 1 },
      { id: "a", display_order: 2 },
    ]);
  });

  it("arrastar de volta à posição original não dispara persistência", () => {
    const onReorder = vi.fn();
    render(
      <CategoryList
        categories={categories}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onCreate={vi.fn()}
        onReorder={onReorder}
      />,
    );

    fireEvent.dragStart(cardOf("Entradas"));
    fireEvent.dragOver(cardOf("Pratos"));
    fireEvent.dragOver(cardOf("Pratos"));
    fireEvent.dragEnd(cardOf("Entradas"));

    expect(visibleOrder()).toEqual(["Entradas", "Pratos", "Sobremesas"]);
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("estado vazio respeita canCreate e mostra o motivo (sem botão que promete criar)", () => {
    const onCreate = vi.fn();
    render(
      <CategoryList
        categories={[]}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onCreate={onCreate}
        onReorder={vi.fn()}
        canCreate={false}
        createDisabledReason="Limite de 0 categorias atingido."
      />,
    );

    const button = screen.getByRole("button", { name: /criar primeira categoria/i });
    expect(button).toBeDisabled();
    expect(screen.getByText("Limite de 0 categorias atingido.")).toBeInTheDocument();
    fireEvent.click(button);
    expect(onCreate).not.toHaveBeenCalled();
  });
});
