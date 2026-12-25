import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BusinessCatalogView } from "../BusinessCatalogPage";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";

function item(
  overrides: Partial<BusinessCatalogItem> & Pick<BusinessCatalogItem, "id" | "name">,
): BusinessCatalogItem {
  return {
    kind: "product",
    description: "",
    price: null,
    active: false,
    category: "",
    image: null,
    createdAt: "2026-01-02T00:00:00.000Z",
    ...overrides,
  };
}

function renderCatalog(items: BusinessCatalogItem[]) {
  const view = render(
    <BusinessCatalogView
      showIdentity={false}
      business={{ name: "Loja Central" }}
      items={items}
      onSave={vi.fn(async () => {})}
      onRemove={vi.fn(async () => {})}
    />,
  );
  const names = () =>
    Array.from(
      view.container.querySelectorAll(".business-catalog__item strong"),
    ).map((heading) => heading.textContent);
  return { ...view, names };
}

describe("catálogo do gestor — ordenação total e cronológica (onda347a)", () => {
  it("recentes compara o instante real e data inválida/ausente vai por último sem derrubar", () => {
    const { names } = renderCatalog([
      item({
        id: "b",
        name: "Bravo 14Z",
        createdAt: "2026-01-01T14:00:00.000Z",
      }),
      item({
        id: "c",
        name: "Zulu data inválida",
        createdAt: "sem-data",
      }),
      item({
        id: "a",
        // 12h em -03:00 é 15h UTC: mais recente que Bravo, apesar de
        // "12" < "14" na comparação de texto.
        name: "Alfa 12-03",
        createdAt: "2026-01-01T12:00:00-03:00",
      }),
      item({
        id: "d",
        name: "Mike sem data",
        createdAt: null as unknown as string,
      }),
    ]);

    expect(names()).toEqual([
      "Alfa 12-03",
      "Bravo 14Z",
      "Mike sem data",
      "Zulu data inválida",
    ]);
  });

  it("empate de instante tem desempate determinístico, independente da ordem de entrada", () => {
    const items = [
      item({ id: "s1", kind: "service", name: "Corte" }),
      item({ id: "p2", kind: "product", name: "Corte" }),
      item({ id: "p1", kind: "product", name: "Barba" }),
    ];
    const expected = ["Barba", "Corte", "Corte"];

    const first = renderCatalog(items);
    expect(first.names()).toEqual(expected);
    const firstKinds = Array.from(
      first.container.querySelectorAll(".business-catalog__item[data-kind]"),
    ).map((node) => node.getAttribute("data-kind"));
    first.unmount();

    const second = renderCatalog([...items].reverse());
    expect(second.names()).toEqual(expected);
    const secondKinds = Array.from(
      second.container.querySelectorAll(".business-catalog__item[data-kind]"),
    ).map((node) => node.getAttribute("data-kind"));
    // Produto antes de serviço no empate de nome, nas duas entradas.
    expect(firstKinds).toEqual(["product", "product", "service"]);
    expect(secondKinds).toEqual(firstKinds);
  });

  it("ordenar por nome também desempata por tipo/id, sem depender da entrada", () => {
    const items = [
      item({ id: "s1", kind: "service", name: "Corte" }),
      item({ id: "p2", kind: "product", name: "Corte" }),
      item({ id: "p1", kind: "product", name: "Água" }),
    ];

    const { container, names } = renderCatalog([...items].reverse());
    fireEvent.change(screen.getByLabelText("Ordenar catálogo"), {
      target: { value: "name" },
    });

    expect(names()).toEqual(["Água", "Corte", "Corte"]);
    expect(
      Array.from(
        container.querySelectorAll(".business-catalog__item[data-kind]"),
      ).map((node) => node.getAttribute("data-kind")),
    ).toEqual(["product", "product", "service"]);
  });
});
