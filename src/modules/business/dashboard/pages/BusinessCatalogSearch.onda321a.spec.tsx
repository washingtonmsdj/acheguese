import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";
import { BusinessCatalogView } from "./BusinessCatalogPage";

const items: BusinessCatalogItem[] = [
  {
    id: "1",
    kind: "product",
    name: "Açaí 500ml",
    description: "Com granola e banana",
    price: 18,
    active: false,
    category: "Sobremesas",
    image: null,
    createdAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "2",
    kind: "service",
    name: "Corte de cabelo",
    description: "Tesoura e máquina",
    price: 40,
    active: false,
    category: "",
    image: null,
    createdAt: "2026-12-02T00:00:00.000Z",
  },
  {
    id: "3",
    kind: "product",
    name: "Pão de queijo",
    description: "Assado na hora",
    price: 6,
    active: false,
    category: "Padaria",
    image: null,
    createdAt: "2026-12-03T00:00:00.000Z",
  },
];

function search(term: string) {
  render(
    <BusinessCatalogView
      showIdentity={false}
      business={{ name: "Empresa Teste" }}
      items={items}
      onSave={vi.fn(async () => {})}
      onRemove={vi.fn(async () => {})}
    />,
  );
  fireEvent.change(screen.getByLabelText("Buscar produtos e serviços"), {
    target: { value: term },
  });
}

describe("busca do catálogo do gestor (onda 321A)", () => {
  it("acha item sem acento na busca: 'acai' encontra 'Açaí'", () => {
    search("acai");
    expect(screen.getByRole("button", { name: "Editar item: Açaí 500ml" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar item: Pão de queijo" })).toBeNull();
    expect(screen.queryByText("Nada com esse nome ou tipo.")).toBeNull();
  });

  it("acha item com acento na busca e sem acento no cadastro", () => {
    search("máquina corte");
    expect(
      screen.getByRole("button", { name: "Editar item: Corte de cabelo" }),
    ).toBeTruthy();
  });

  it("termos em qualquer ordem e entre campos (categoria + nome)", () => {
    search("sobremesas acai");
    expect(screen.getByRole("button", { name: "Editar item: Açaí 500ml" })).toBeTruthy();
    expect(screen.queryByText("Nada com esse nome ou tipo.")).toBeNull();
  });

  it("mostra a descrição durante a busca, porque ela também é procurada", () => {
    search("granola");
    expect(screen.getByText("Com granola e banana")).toBeTruthy();
  });

  it("termo inexistente segue vazio honesto", () => {
    search("xyz-inexistente");
    expect(screen.getByText("Nada com esse nome ou tipo.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar item: Açaí 500ml" })).toBeNull();
  });
});
