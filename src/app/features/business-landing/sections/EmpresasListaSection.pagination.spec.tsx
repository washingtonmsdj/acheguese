import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { EmpresasListaSection } from "./EmpresasListaSection";
import type { Business } from "./types";
import { QUICK_FILTERS } from "../utils/landing.constants";
import { applyBusinessFilterSet } from "../utils/businessHelpers";

function business(id: string, isOpen = false): Business {
  return {
    id,
    business_data_id: id,
    name: `Empresa ${id}`,
    category: "outros",
    rating: 0,
    reviews: 0,
    distance: "N/A",
    walkTime: "N/A",
    description: "",
    tags: [],
    premium: false,
    isOpen,
    neighborRecs: 0,
    favoritesCount: 0,
    lastVisit: "",
    coords: { lat: 0, lng: 0 },
  };
}

function renderLista(props: Partial<Parameters<typeof EmpresasListaSection>[0]> = {}) {
  return render(
    <MemoryRouter>
      <EmpresasListaSection
        businesses={[business("1")]}
        mapHref="/mapa"
        savedBusinesses={new Set()}
        onToggleSave={vi.fn()}
        onOpenBusiness={vi.fn()}
        {...props}
      />
    </MemoryRouter>,
  );
}

describe("EmpresasListaSection paginacao do servidor", () => {
  it("com hasMore, contagem e parcial (N+) e botao carrega proxima pagina", () => {
    const onLoadMore = vi.fn();
    renderLista({ hasMore: true, onLoadMore });

    expect(screen.getByText(/Todas as empresas \(1\+\)/)).toBeTruthy();
    expect(screen.getByText("Há mais empresas no território")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Carregar mais empresas do território" }),
    );
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it("sem hasMore, nao afirma parcial nem oferece proxima pagina", () => {
    renderLista({ hasMore: false, onLoadMore: vi.fn() });

    expect(screen.getByText(/Todas as empresas \(1\)/)).toBeTruthy();
    expect(screen.getByText("Todos os resultados exibidos")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Carregar mais empresas do território" }),
    ).toBeNull();
  });

  it("vazio com hasMore nao afirma 'nenhuma encontrada' e permite continuar", () => {
    const onLoadMore = vi.fn();
    renderLista({ businesses: [], hasMore: true, onLoadMore });

    expect(screen.getByText("Nenhuma empresa nas páginas carregadas")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Carregar mais empresas" }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });
});

describe("chips rapidos com fonte real", () => {
  it("nao oferece chip WhatsApp (sem fonte no read model publico)", () => {
    expect(QUICK_FILTERS.map((filter) => filter.id)).not.toContain("whatsapp");
  });

  it("open_now filtra pelo isOpen derivado de opening_hours", () => {
    const aberta = business("a", true);
    const fechada = business("f", false);
    expect(applyBusinessFilterSet([aberta, fechada], ["open_now"])).toEqual([aberta]);
  });
});
