import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AdminTerritoryViewSection } from "../AdminTerritoryViewSection";
import type { FilterState, TerritoryNode } from "../types";
import { buildTree } from "../../utils/treeUtils";

function node(partial: Partial<TerritoryNode> & Pick<TerritoryNode, "id" | "name">): TerritoryNode {
  return {
    slug: partial.id,
    type: "city",
    status: "active",
    parent_id: null,
    is_selector_active: true,
    is_landing_enabled: false,
    is_navigable: false,
    ...partial,
  };
}

const state = node({ id: "ba", name: "Bahia", type: "state" });
const city = node({ id: "ssa", name: "Salvador", parent_id: "ba" });

function section(locations: readonly TerritoryNode[], filterState: FilterState = { active: null, type: "all" }) {
  return (
    <AdminTerritoryViewSection
      filterState={filterState}
      searchQuery=""
      locations={locations}
      groups={[]}
      groupMembers={new Map()}
      isToggling={false}
      onToggleLocation={vi.fn()}
      onToggleGroup={vi.fn()}
      onToggleLocationFlag={vi.fn()}
      onToggleGroupFlag={vi.fn()}
      onEditGroup={vi.fn()}
    />
  );
}

describe("buildTree honesto (onda 341A)", () => {
  it("órfão vira raiz visível e é reportado, não some", () => {
    const result = buildTree([city]);
    expect(result.roots.map((n) => n.id)).toEqual(["ssa"]);
    expect(result.orphanIds).toEqual(["ssa"]);
  });

  it("id duplicado e ciclo lançam em vez de árvore parcial/vazia", () => {
    expect(() => buildTree([city, { ...city, name: "Outra" }])).toThrow();
    const a = node({ id: "a", name: "A", parent_id: "b" });
    const b = node({ id: "b", name: "B", parent_id: "a" });
    expect(() => buildTree([a, b])).toThrow();
    expect(() => buildTree([node({ id: "x", name: "X", parent_id: "x" })])).toThrow();
  });
});

describe("AdminTerritoryViewSection erro ≠ vazio (onda 341A)", () => {
  it("filtro de ocultos mostra cidade órfã do filtro, sem vazio falso", () => {
    render(section([state, { ...city, is_selector_active: false }], { active: false, type: "all" }));
    expect(screen.getByText("Salvador")).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma localização encontrada")).not.toBeInTheDocument();
    expect(screen.getByText(/sem localização-mãe nesta leitura/)).toBeInTheDocument();
  });

  it("erro de leitura mantém última árvore provada, com alerta e retry", () => {
    const { rerender } = render(section([state, city]));
    expect(screen.getByText("Salvador")).toBeInTheDocument();

    const a = node({ id: "a", name: "A", parent_id: "b" });
    const b = node({ id: "b", name: "B", parent_id: "a" });
    rerender(section([a, b]));

    expect(screen.getByRole("alert")).toHaveTextContent(/Erro ao montar a árvore/);
    expect(screen.getByText(/última leitura provada/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Recarregar leitura/ })).toBeInTheDocument();
    expect(screen.getByText("Salvador")).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma localização encontrada")).not.toBeInTheDocument();
  });

  it("erro sem leitura provada não afirma território vazio", () => {
    const a = node({ id: "a", name: "A", parent_id: "b" });
    const b = node({ id: "b", name: "B", parent_id: "a" });
    render(section([a, b]));
    expect(screen.getByRole("alert")).toHaveTextContent(/Erro ao montar a árvore/);
    expect(screen.getByRole("button", { name: /Recarregar leitura/ })).toBeInTheDocument();
    expect(screen.queryByText("Nenhuma localização encontrada")).not.toBeInTheDocument();
  });

  it("vazio provado continua vazio, sem erro inventado", () => {
    render(section([]));
    expect(screen.getByText("Nenhuma localização encontrada")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
