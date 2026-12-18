import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { BusinessCatalogView } from "../BusinessCatalogPage";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";

const item: BusinessCatalogItem = {
  id: "p1",
  kind: "product",
  name: "Bolo de cenoura",
  description: "Com cobertura",
  price: 25,
  active: true,
  category: "Bolos",
  image: null,
  createdAt: "2026-01-01",
};

function renderView() {
  return render(
    <MemoryRouter>
      <BusinessCatalogView
        showIdentity={false}
        business={{ name: "Padaria Central" }}
        items={[item]}
        onSave={vi.fn(async () => {})}
        onRemove={vi.fn(async () => {})}
      />
    </MemoryRouter>,
  );
}

function openEditorAndRename() {
  fireEvent.click(screen.getAllByRole("button", { name: "Editar item: Bolo de cenoura" })[0]);
  const name = screen.getByDisplayValue("Bolo de cenoura");
  fireEvent.change(name, { target: { value: "Bolo de chocolate" } });
  return name;
}

describe("BusinessCatalogView — fechar formulário não descarta edição em silêncio (onda308a)", () => {
  it("cancelar com alteração pede confirmação e continuar editando preserva o rascunho", () => {
    renderView();
    openEditorAndRename();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.getByText("Descartar alterações?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));
    expect(screen.getByDisplayValue("Bolo de chocolate")).toBeInTheDocument();
  });

  it("confirmar o descarte fecha o formulário", () => {
    renderView();
    openEditorAndRename();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(screen.getByRole("button", { name: "Descartar alterações" }));

    expect(screen.queryByDisplayValue("Bolo de chocolate")).not.toBeInTheDocument();
    expect(screen.queryByText("Descartar alterações?")).not.toBeInTheDocument();
  });

  it("cancelar sem alteração fecha direto, sem confirmação", () => {
    renderView();
    fireEvent.click(screen.getAllByRole("button", { name: "Editar item: Bolo de cenoura" })[0]);
    expect(screen.getByDisplayValue("Bolo de cenoura")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByText("Descartar alterações?")).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("Bolo de cenoura")).not.toBeInTheDocument();
  });

  it("item novo com nome digitado também pede confirmação ao cancelar", () => {
    renderView();
    fireEvent.click(screen.getByRole("button", { name: /Adicionar item/ }));
    const name = screen.getByLabelText(/Nome/);
    fireEvent.change(name, { target: { value: "Pão de queijo" } });

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.getByText("Descartar alterações?")).toBeInTheDocument();
  });
});
