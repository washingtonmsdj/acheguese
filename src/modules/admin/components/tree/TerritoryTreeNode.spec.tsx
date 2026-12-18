import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TerritoryTreeNode } from "./TerritoryTreeNode";
import { territorySubtreeMatchesSearch } from "./TerritoryTreeNode.model";
import type { TerritoryNode } from "../../sections/types";

function node(partial: Partial<TerritoryNode>): TerritoryNode {
  return {
    id: "n1",
    name: "Nó",
    slug: "no",
    type: "district",
    status: "active",
    parent_id: null,
    is_selector_active: true,
    is_landing_enabled: true,
    is_navigable: true,
    ...partial,
  } as TerritoryNode;
}

function renderNode(
  n: TerritoryNode,
  opts: {
    searchQuery?: string;
    groups?: TerritoryNode[];
    allLocations?: TerritoryNode[];
  } = {},
) {
  return render(
    <TerritoryTreeNode
      node={n}
      groups={opts.groups ?? []}
      groupMembers={new Map()}
      allLocations={opts.allLocations ?? [n]}
      depth={0}
      searchQuery={opts.searchQuery ?? ""}
      onToggleLocation={vi.fn()}
      onToggleGroup={vi.fn()}
      onEditGroup={vi.fn()}
      onToggleLocationFlag={vi.fn()}
      onToggleGroupFlag={vi.fn()}
      isToggling={false}
    />,
  );
}

describe("TerritoryTreeNode — onda 340A", () => {
  it("país (sem toggle) não apaga a subárvore inteira", () => {
    const district = node({ id: "d1", name: "Pituba", slug: "pituba" });
    const city = node({
      id: "c1", name: "Salvador", slug: "salvador", type: "city",
      children: [district],
    });
    const state = node({
      id: "s1", name: "Bahia", slug: "bahia", type: "state",
      children: [city],
    });
    const country = node({
      id: "br", name: "Brasil", slug: "brasil", type: "country",
      children: [state],
    });
    renderNode(country);
    expect(screen.getByText("Brasil")).toBeTruthy();
    expect(screen.getByText("Bahia")).toBeTruthy();
    expect(screen.getByText("Salvador")).toBeTruthy();
    // Cidade (depth 2) nasce recolhida: expandir revela o bairro.
    fireEvent.click(screen.getByLabelText("Expandir"));
    expect(screen.getByText("Pituba")).toBeTruthy();
    // País não tem switches; estado/cidade/bairro têm 3 cada.
    expect(screen.getAllByRole("switch")).toHaveLength(9);
  });

  it("neighborhood é bairro visível e alternável, não some da árvore", () => {
    renderNode(node({ name: "Itapuã", slug: "itapua", type: "neighborhood" }));
    expect(screen.getByText("Itapuã")).toBeTruthy();
    expect(screen.getByText("Bairro")).toBeTruthy();
    expect(screen.getAllByRole("switch")).toHaveLength(3);
  });

  it("busca acha neto: ancestrais aparecem, irmão que não casa some", () => {
    const target = node({
      id: "d1", name: "Conceição da Praia", slug: "conceicao-da-praia",
    });
    const sibling = node({ id: "d2", name: "Pituba", slug: "pituba" });
    const city = node({
      id: "c1", name: "Salvador", slug: "salvador", type: "city",
      children: [target, sibling],
    });
    const state = node({
      id: "s1", name: "Bahia", slug: "bahia", type: "state",
      children: [city],
    });
    renderNode(state, { searchQuery: "conceicao" });
    expect(screen.getByText("Bahia")).toBeTruthy();
    expect(screen.getByText("Salvador")).toBeTruthy();
    expect(screen.getByText("Conceição da Praia")).toBeTruthy();
    expect(screen.queryByText("Pituba")).toBeNull();
  });

  it("status pending é Pendente e fora do contrato é desconhecido, nunca Inativo", () => {
    const { rerender } = renderNode(
      node({ name: "Pituba", slug: "pituba", status: "pending" }),
    );
    expect(screen.getByText("Pendente")).toBeTruthy();
    expect(screen.queryByText("Inativo")).toBeNull();
    rerender(
      <TerritoryTreeNode
        node={node({
          name: "Pituba", slug: "pituba",
          status: "archived" as TerritoryNode["status"],
        })}
        groups={[]}
        groupMembers={new Map()}
        allLocations={[]}
        depth={0}
        searchQuery=""
        onToggleLocation={vi.fn()}
        onToggleGroup={vi.fn()}
        onEditGroup={vi.fn()}
        onToggleLocationFlag={vi.fn()}
        onToggleGroupFlag={vi.fn()}
        isToggling={false}
      />,
    );
    expect(screen.getByText("Status desconhecido")).toBeTruthy();
    expect(screen.queryByText("Inativo")).toBeNull();
    // Fail-closed: toggles travados fora de active.
    for (const sw of screen.getAllByRole("switch")) {
      expect((sw as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it("busca na cidade não vaza grupos que não casam; membro casando traz o grupo", () => {
    const member = node({ id: "d1", name: "Pituba", slug: "pituba" });
    const other = node({ id: "d2", name: "Itapuã", slug: "itapua" });
    const city = node({
      id: "c1", name: "Salvador", slug: "salvador", type: "city",
      children: [member, other],
    });
    const groups = [
      node({
        id: "g1", name: "Orla Norte", slug: "orla-norte",
        type: "territorial_group", parent_id: "c1", member_ids: ["d1"],
      }),
      node({
        id: "g2", name: "Centro Histórico", slug: "centro-historico",
        type: "territorial_group", parent_id: "c1", member_ids: ["d2"],
      }),
    ];
    const all = [city, member, other, ...groups];
    const { unmount } = renderNode(city, {
      searchQuery: "orla", groups, allLocations: all,
    });
    expect(screen.getByText("Orla Norte")).toBeTruthy();
    expect(screen.queryByText("Centro Histórico")).toBeNull();
    unmount();
    renderNode(city, { searchQuery: "pituba", groups, allLocations: all });
    expect(screen.getByText("Salvador")).toBeTruthy();
    expect(screen.getByText("Orla Norte")).toBeTruthy();
    expect(screen.queryByText("Centro Histórico")).toBeNull();
  });

  it("modelo: ciclo na árvore não trava a busca", () => {
    const a = node({ id: "a", name: "A", slug: "a", type: "state" });
    const b = node({ id: "b", name: "B", slug: "b", type: "city" });
    (a as { children?: TerritoryNode[] }).children = [b];
    (b as { children?: TerritoryNode[] }).children = [a];
    expect(territorySubtreeMatchesSearch(a, [], [a, b], "zzz")).toBe(false);
    expect(territorySubtreeMatchesSearch(a, [], [a, b], "b")).toBe(true);
    expect(territorySubtreeMatchesSearch(a, [], [a, b], "  ")).toBe(true);
  });
});
