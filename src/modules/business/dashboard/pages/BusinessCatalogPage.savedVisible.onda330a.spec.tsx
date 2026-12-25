import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";
import { BusinessCatalogView } from "./BusinessCatalogPage";

const service: BusinessCatalogItem = {
  id: "s1",
  kind: "service",
  name: "Aula de violão",
  description: "",
  price: null,
  active: true,
  category: "",
  image: null,
  createdAt: "2026-01-01",
};
const product: BusinessCatalogItem = {
  id: "p1",
  kind: "product",
  name: "Bolo de cenoura",
  description: "",
  price: 25,
  active: true,
  category: "Doces",
  image: null,
  createdAt: "2026-01-02",
};

function view(items: BusinessCatalogItem[], onSave = vi.fn(async () => {})) {
  return (
    <MemoryRouter>
      <BusinessCatalogView
        showIdentity={false}
        business={{ name: "Loja" }}
        items={items}
        onSave={onSave}
        onRemove={vi.fn(async () => {})}
      />
    </MemoryRouter>
  );
}

describe("BusinessCatalogView — item salvo fica visível (onda330a)", () => {
  it("criar produto com filtro Serviços ativo não some sob sucesso", async () => {
    const onSave = vi.fn(async () => {});
    const { rerender } = render(view([service], onSave));
    fireEvent.change(screen.getByLabelText("Filtrar por tipo"), {
      target: { value: "service" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Adicionar item/ }));
    fireEvent.change(screen.getByLabelText(/Nome/), {
      target: { value: "Bolo de cenoura" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar item" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    // Pai recarrega a lista já com o item gravado.
    rerender(view([service, product], onSave));
    expect(
      await screen.findByRole("button", { name: "Editar item: Bolo de cenoura" }),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText("Filtrar por tipo") as HTMLSelectElement).value,
    ).toBe("all");
  });

  it("editar nome para fora da busca não some sob sucesso", async () => {
    const onSave = vi.fn(async () => {});
    const { rerender } = render(view([product], onSave));
    fireEvent.change(screen.getByLabelText("Buscar produtos e serviços"), {
      target: { value: "cenoura" },
    });
    fireEvent.click(
      screen.getAllByRole("button", { name: "Editar item: Bolo de cenoura" })[0],
    );
    fireEvent.change(screen.getByLabelText(/Nome/), {
      target: { value: "Torta de limão" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar item" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    rerender(view([{ ...product, name: "Torta de limão" }], onSave));
    expect(
      await screen.findByRole("button", { name: "Editar item: Torta de limão" }),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText("Buscar produtos e serviços") as HTMLInputElement)
        .value,
    ).toBe("");
  });

  it("salvar item que já casa com o filtro mantém o filtro", async () => {
    const onSave = vi.fn(async () => {});
    const { rerender } = render(view([service], onSave));
    fireEvent.change(screen.getByLabelText("Filtrar por tipo"), {
      target: { value: "service" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Adicionar item/ }));
    fireEvent.change(screen.getByLabelText(/Tipo/), {
      target: { value: "service" },
    });
    fireEvent.change(screen.getByLabelText(/Nome/), {
      target: { value: "Aula de piano" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar item" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    rerender(
      view(
        [service, { ...service, id: "s2", name: "Aula de piano" }],
        onSave,
      ),
    );
    expect(
      await screen.findByRole("button", { name: "Editar item: Aula de piano" }),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText("Filtrar por tipo") as HTMLSelectElement).value,
    ).toBe("service");
  });
});
