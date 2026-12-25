import { fireEvent, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { BusinessCatalogView } from "../BusinessCatalogPage";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";

const item: BusinessCatalogItem = {
  id: "p1",
  kind: "product",
  name: "Bolo de cenoura",
  description: "Com cobertura",
  price: 25.5,
  active: true,
  category: "Doces",
  image: "/images/quebrada.jpg",
  createdAt: "2026-01-01",
};

function view(items: BusinessCatalogItem[]) {
  return (
    <MemoryRouter>
      <BusinessCatalogView
        showIdentity={false}
        business={{ name: "Padaria Central" }}
        items={items}
        onSave={vi.fn(async () => {})}
        onRemove={vi.fn(async () => {})}
      />
    </MemoryRouter>
  );
}

describe("BusinessCatalogView — foto quebrada (onda306a)", () => {
  it("erro de carregamento troca a foto quebrada pelo ícone na lista e na prévia", () => {
    const { container } = render(view([item]));

    const imgs = container.querySelectorAll("img");
    expect(imgs.length).toBe(2);
    imgs.forEach((img) => fireEvent.error(img));

    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(container.textContent).toContain("Bolo de cenoura");
  });

  it("trocar a foto depois do erro volta a mostrar imagem (erro não gruda)", () => {
    const { container, rerender } = render(view([item]));
    container
      .querySelectorAll("img")
      .forEach((img) => fireEvent.error(img));
    expect(container.querySelectorAll("img")).toHaveLength(0);

    rerender(view([{ ...item, image: "/images/nova.jpg" }]));

    const imgs = container.querySelectorAll("img");
    expect(imgs.length).toBe(2);
    imgs.forEach((img) =>
      expect(img.getAttribute("src")).toBe("/images/nova.jpg"),
    );
  });
});
