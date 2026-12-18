import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { BusinessCatalogView } from "../BusinessCatalogPage";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";

const item: BusinessCatalogItem = {
  id: "p1",
  kind: "product",
  name: "Bolo de cenoura",
  description: "",
  price: 25.5,
  active: true,
  category: "",
  image: "https://example.com/bolo.jpg",
  createdAt: "2026-01-01",
};

function renderView(props: { photosLoading?: boolean }) {
  return render(
    <MemoryRouter>
      <BusinessCatalogView
        showIdentity={false}
        business={{ name: "Padaria Central" }}
        items={[item]}
        photos={[]}
        photosLoading={props.photosLoading}
        onSave={vi.fn(async () => {})}
        onRemove={vi.fn(async () => {})}
      />
    </MemoryRouter>,
  );
}

describe("BusinessCatalogView — galeria carregando (onda 307A)", () => {
  it("não afirma galeria vazia enquanto as fotos ainda carregam", async () => {
    renderView({ photosLoading: true });

    fireEvent.click(screen.getAllByRole("button", { name: "Editar item: Bolo de cenoura" })[0]);

    expect(
      await screen.findByText(/Carregando fotos da galeria/i),
    ).toBeTruthy();
    expect(
      screen.queryByText(/Adicione fotos na seção Fotos da empresa/i),
    ).toBeNull();
    // Seletor travado durante a leitura: a foto atual é mantida, não
    // vira "Sem foto" por uma lista ainda não carregada.
    const select = screen.getByLabelText(/Foto da galeria/i) as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(select.value).toBe("https://example.com/bolo.jpg");
  });

  it("item novo também não recebe a orientação de galeria vazia no loading", async () => {
    renderView({ photosLoading: true });

    fireEvent.click(screen.getByRole("button", { name: /Adicionar item/i }));

    expect(
      await screen.findByText(/Carregando fotos da galeria/i),
    ).toBeTruthy();
    expect(
      screen.queryByText(/Adicione fotos na seção Fotos da empresa/i),
    ).toBeNull();
    const select = screen.getByLabelText(/Foto da galeria/i) as HTMLSelectElement;
    expect(select.disabled).toBe(true);
  });

  it("leitura assentada mantém a orientação normal e o seletor livre", async () => {
    renderView({ photosLoading: false });

    fireEvent.click(screen.getAllByRole("button", { name: "Editar item: Bolo de cenoura" })[0]);

    expect(
      await screen.findByText(/Adicione fotos na seção Fotos da empresa/i),
    ).toBeTruthy();
    expect(screen.queryByText(/Carregando fotos da galeria/i)).toBeNull();
    const select = screen.getByLabelText(/Foto da galeria/i) as HTMLSelectElement;
    expect(select.disabled).toBe(false);
  });
});
