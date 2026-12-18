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

function renderView(props: { photosError?: string; onRetryPhotos?: () => void }) {
  return render(
    <MemoryRouter>
      <BusinessCatalogView
        showIdentity={false}
        business={{ name: "Padaria Central" }}
        items={[item]}
        photos={[]}
        photosError={props.photosError}
        onRetryPhotos={props.onRetryPhotos}
        onSave={vi.fn(async () => {})}
        onRemove={vi.fn(async () => {})}
      />
    </MemoryRouter>,
  );
}

describe("BusinessCatalogView — erro da galeria (onda 286A)", () => {
  it("não afirma galeria vazia quando a leitura das fotos falhou", async () => {
    const onRetryPhotos = vi.fn();
    renderView({ photosError: "Falha de rede", onRetryPhotos });

    fireEvent.click(screen.getByRole("button", { name: "Editar Bolo de cenoura" }));

    expect(
      await screen.findByText(/não significa que a galeria esteja vazia/i),
    ).toBeTruthy();
    expect(
      screen.queryByText(/Adicione fotos na seção Fotos da empresa/i),
    ).toBeNull();
    // Seletor travado: sem leitura confiável, salvar não pode apagar a foto atual.
    const select = screen.getByLabelText(/Foto da galeria/i) as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(select.value).toBe("https://example.com/bolo.jpg");

    fireEvent.click(
      screen.getByRole("button", { name: /Tentar carregar as fotos novamente/i }),
    );
    expect(onRetryPhotos).toHaveBeenCalledTimes(1);
  });

  it("sem erro, mantém a orientação normal de adicionar fotos", async () => {
    renderView({});
    fireEvent.click(screen.getByRole("button", { name: "Editar Bolo de cenoura" }));
    expect(
      await screen.findByText(/Adicione fotos na seção Fotos da empresa/i),
    ).toBeTruthy();
    const select = screen.getByLabelText(/Foto da galeria/i) as HTMLSelectElement;
    expect(select.disabled).toBe(false);
  });
});
