import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";
import { BusinessCatalogView } from "./BusinessCatalogPage";

// Fotos sem legenda chegam todas como "Foto da galeria": sem prévia, o
// gestor escolhe a foto do produto no escuro (onda 322A).
// A galeria guarda referências storage:// (asset.reference), não URLs.
const owner = "11111111-1111-4111-8111-111111111111";
const fachada = "22222222-2222-4222-8222-222222222222";
const produto = "33333333-3333-4333-8333-333333333333";
const bolo = "44444444-4444-4444-8444-444444444444";
const reference = (asset: string) =>
  `storage://media-assets/${owner}/business_gallery/v1/${asset}.jpg`;
const photos = [
  { value: reference(fachada), label: "Foto da galeria" },
  { value: reference(produto), label: "Foto da galeria" },
];

function renderView(items: BusinessCatalogItem[] = []) {
  render(
    <BusinessCatalogView
      showIdentity={false}
      business={{ name: "Empresa Teste" }}
      items={items}
      photos={photos}
      onSave={vi.fn(async () => {})}
      onRemove={vi.fn(async () => {})}
    />,
  );
}

describe("prévia da foto no formulário do catálogo (onda 322A)", () => {
  it("mostra a foto escolhida e troca junto com a seleção", () => {
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar item" }));
    expect(screen.queryByAltText("Prévia da foto selecionada")).toBeNull();

    const select = screen.getByLabelText(/Foto da galeria/);
    fireEvent.change(select, { target: { value: photos[1].value } });
    const preview = screen.getByAltText("Prévia da foto selecionada");
    expect(preview.getAttribute("src")).toContain(produto);

    fireEvent.change(select, { target: { value: photos[0].value } });
    expect(
      screen.getByAltText("Prévia da foto selecionada").getAttribute("src"),
    ).toContain(fachada);

    fireEvent.change(select, { target: { value: "" } });
    expect(screen.queryByAltText("Prévia da foto selecionada")).toBeNull();
  });

  it("foto selecionada que não carrega avisa em vez de salvar no escuro", () => {
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar item" }));
    const select = screen.getByLabelText(/Foto da galeria/);
    fireEvent.change(select, { target: { value: photos[1].value } });

    fireEvent.error(screen.getByAltText("Prévia da foto selecionada"));
    expect(screen.queryByAltText("Prévia da foto selecionada")).toBeNull();
    expect(screen.getByText(/foto selecionada não carregou/i)).toBeTruthy();

    // Trocar para uma foto boa limpa o aviso e mostra a nova prévia.
    fireEvent.change(select, { target: { value: photos[0].value } });
    expect(screen.queryByText(/foto selecionada não carregou/i)).toBeNull();
    expect(
      screen.getByAltText("Prévia da foto selecionada").getAttribute("src"),
    ).toContain(fachada);
  });

  it("ao editar, a foto atual fora da galeria também tem prévia", () => {
    renderView([
      {
        id: "1",
        kind: "product",
        name: "Bolo de cenoura",
        description: "",
        price: 25,
        active: true,
        category: "Doces",
        image: reference(bolo),
        createdAt: "2026-12-01T00:00:00.000Z",
      },
    ]);
    fireEvent.click(
      screen.getAllByRole("button", { name: "Editar item: Bolo de cenoura" })[0],
    );
    expect(
      screen.getByAltText("Prévia da foto selecionada").getAttribute("src"),
    ).toContain(bolo);
  });
});
