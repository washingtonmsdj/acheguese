import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { BusinessCatalogView } from "../BusinessCatalogPage";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";

function item(
  id: string,
  kind: BusinessCatalogItem["kind"],
  name: string,
  createdAt: string,
  active = true,
): BusinessCatalogItem {
  return {
    id,
    kind,
    name,
    description: "",
    price: 10,
    active,
    category: "",
    image: null,
    createdAt,
  };
}

function renderView(items: BusinessCatalogItem[]) {
  return render(
    <MemoryRouter>
      <BusinessCatalogView
        showIdentity={false}
        business={{ name: "Padaria Central" }}
        items={items}
        onSave={vi.fn(async () => {})}
        onRemove={vi.fn(async () => {})}
      />
    </MemoryRouter>,
  );
}

function previewNames(container: HTMLElement): string[] {
  return Array.from(
    container.querySelectorAll(".business-catalog__preview li strong"),
  ).map((node) => node.textContent ?? "");
}

describe("BusinessCatalogView — prévia segue a ordem 'recentes' (onda316a)", () => {
  it("prévia pública só produtos recentes; serviço ativo é declarado fora da vitrine", () => {
    // Ordem bruta de list(): produtos primeiro, serviços depois.
    const { container } = renderView([
      item("p1", "product", "Produto antigo 1", "2026-01-01T10:00:00Z"),
      item("p2", "product", "Produto antigo 2", "2026-01-02T10:00:00Z"),
      item("p3", "product", "Produto antigo 3", "2026-01-03T10:00:00Z"),
      item("p4", "product", "Produto antigo 4", "2026-01-04T10:00:00Z"),
      item("s1", "service", "Serviço recém-criado", "2026-02-01T10:00:00Z"),
      item("s2", "service", "Serviço inativo novo", "2026-03-01T10:00:00Z", false),
    ]);

    expect(previewNames(container)).toEqual([
      "Produto antigo 4",
      "Produto antigo 3",
      "Produto antigo 2",
      "Produto antigo 1",
    ]);
    expect(container.textContent).toContain(
      "1 serviço ativo ainda não aparece na página pública.",
    );
  });

  it("empate de data tem ordem total determinística (nome), igual em qualquer entrada", () => {
    const sameDay = "2026-01-10T10:00:00Z";
    const forward = renderView([
      item("p2", "product", "Bolo", sameDay),
      item("s1", "service", "Aluguel de salão", sameDay),
      item("p1", "product", "Água", sameDay),
    ]);
    const reversed = renderView([
      item("p1", "product", "Água", sameDay),
      item("s1", "service", "Aluguel de salão", sameDay),
      item("p2", "product", "Bolo", sameDay),
    ]);

    expect(previewNames(forward.container)).toEqual(["Água", "Bolo"]);
    expect(previewNames(reversed.container)).toEqual(
      previewNames(forward.container),
    );
  });
});
