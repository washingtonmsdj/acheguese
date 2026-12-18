import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BusinessCatalogView } from "../BusinessCatalogPage";
import type { BusinessCatalogItem } from "@/core/business/services/businessCatalogService";

const item: BusinessCatalogItem = {
  id: "p1",
  kind: "product",
  name: "Livro usado",
  description: "",
  price: 25,
  active: true,
  category: "Livros",
  image: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

function renderView(props: Partial<Parameters<typeof BusinessCatalogView>[0]> = {}) {
  return render(
    <BusinessCatalogView
      showIdentity={false}
      business={{ name: "Sebo Central" }}
      items={[item]}
      onSave={vi.fn(async () => {})}
      onRemove={vi.fn(async () => {})}
      {...props}
    />,
  );
}

describe("BusinessCatalogView — erro de atualização com itens provados (onda 327A)", () => {
  it("mantém os itens já carregados e avisa sem bloquear o gestor", () => {
    const onRetry = vi.fn();
    renderView({ error: "Falha de rede", onRetry });

    // Item provado continua visível (lista + prévia), nunca some atrás do erro.
    expect(screen.getAllByText("Livro usado").length).toBeGreaterThan(0);
    expect(screen.getByText(/Não foi possível atualizar o catálogo/)).toBeTruthy();
    expect(screen.queryByText("Não foi possível carregar o catálogo.")).toBeNull();

    const add = screen.getByRole("button", { name: /Adicionar item/ });
    expect((add as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("erro sem nenhum item provado continua bloqueante", () => {
    renderView({ items: [], error: "Falha de rede", onRetry: vi.fn() });

    expect(screen.getByText("Não foi possível carregar o catálogo.")).toBeTruthy();
    expect(screen.queryByText(/Não foi possível atualizar o catálogo/)).toBeNull();
    const add = screen.getByRole("button", { name: /Adicionar item/ });
    expect((add as HTMLButtonElement).disabled).toBe(true);
  });

  it("sem erro, nenhum alerta é mostrado", () => {
    renderView();

    expect(screen.getAllByText("Livro usado").length).toBeGreaterThan(0);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
