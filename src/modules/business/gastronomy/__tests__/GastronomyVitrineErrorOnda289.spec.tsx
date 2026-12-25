import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/business/gastronomy/components", () => ({
  GastronomyCard: () => <div>card</div>,
}));
vi.mock("@/modules/business/gastronomy/constants", () => ({
  getCuisineLabel: (value: string) => value,
}));

import { BusinessListSection } from "../pages/landing/components/BusinessListSection";

// framer-motion whileInView exige IntersectionObserver (ausente no jsdom)
class IntersectionObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.IntersectionObserver =
  IntersectionObserverStub as unknown as typeof IntersectionObserver;

const baseProps = {
  businesses: [],
  displayLayout: "grid" as const,
  distanceMap: new Map<string, number>(),
  totalCount: 0,
  subtitle: "Catálogo completo",
  isLoading: false,
  isError: false,
  onRetry: vi.fn(),
  canLoadMore: false,
  isFetchingMore: false,
  hasActiveFilters: false,
  searchQuery: "",
  onLoadMore: vi.fn(),
  onClearFilters: vi.fn(),
  onRemoveSearchQuery: vi.fn(),
  onRemoveCuisineFilter: vi.fn(),
};

describe("BusinessListSection erro != vazio (onda 289A)", () => {
  it("erro sem itens mostra falha + retry, nunca 'nenhum encontrado' nem contagem 0", () => {
    const onRetry = vi.fn();
    render(<BusinessListSection {...baseProps} isError onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText(/Não foi possível carregar os restaurantes/)).toBeTruthy();
    expect(screen.queryByText(/Nenhum restaurante encontrado/)).toBeNull();
    expect(screen.queryByText(/0 restaurantes/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("vazio confirmado segue afirmando nenhum encontrado", () => {
    render(<BusinessListSection {...baseProps} />);
    expect(screen.getByText(/Nenhum restaurante encontrado/)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
