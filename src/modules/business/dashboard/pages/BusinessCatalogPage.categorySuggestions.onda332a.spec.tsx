import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";
import { BusinessCatalogView } from "./BusinessCatalogPage";

function product(
  id: string,
  category: string,
  kind: BusinessCatalogItem["kind"] = "product",
): BusinessCatalogItem {
  return {
    id,
    kind,
    name: `Item ${id}`,
    description: "",
    price: 10,
    active: true,
    category,
    image: null,
    createdAt: "2026-01-01",
  };
}

function openForm(items: BusinessCatalogItem[]) {
  const { container } = render(
    <MemoryRouter>
      <BusinessCatalogView
        showIdentity={false}
        business={{ name: "Loja" }}
        items={items}
        onSave={vi.fn(async () => {})}
        onRemove={vi.fn(async () => {})}
      />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Adicionar item" }));
  const input = screen.getByLabelText(/Categoria \(opcional\)/);
  const listId = input.getAttribute("list");
  const options = listId
    ? Array.from(
        container.ownerDocument.querySelectorAll(
          `#${listId} option`,
        ),
      ).map((option) => option.getAttribute("value"))
    : [];
  return { input, options };
}

describe("BusinessCatalogView — sugestões de categoria existentes (onda332a)", () => {
  it("sugere cada categoria uma vez, dobrando caixa/acento/espaço, sem a reservada", () => {
    const { options } = openForm([
      product("p1", "Bebidas"),
      product("p2", "bebidas"),
      product("p3", "Açaí"),
      product("p4", "acai"),
      product("p5", "  Bebidas   geladas "),
      product("p6", "bebidas geladas"),
      product("p7", ""),
      product("p8", "Todas"),
      product("s1", "Serviços", "service"),
    ]);
    expect(options).toEqual(["Açaí", "Bebidas", "Bebidas geladas"]);
  });

  it("categoria nova continua texto livre (sugestão não trava a escrita)", () => {
    const { input } = openForm([product("p1", "Bebidas")]);
    fireEvent.change(input, { target: { value: "Mercearia" } });
    expect((input as HTMLInputElement).value).toBe("Mercearia");
  });

  it("sem categoria existente, nenhuma sugestão é inventada", () => {
    const { options } = openForm([product("p1", "")]);
    expect(options).toEqual([]);
  });
});
