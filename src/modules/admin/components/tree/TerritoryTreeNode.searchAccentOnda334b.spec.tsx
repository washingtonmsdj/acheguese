import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TerritoryTreeNode } from "./TerritoryTreeNode";
import type { TerritoryNode } from "../../sections/types";

function node(partial: Partial<TerritoryNode>): TerritoryNode {
  return {
    id: "n1",
    name: "São Cristóvão",
    slug: "sao-cristovao",
    type: "district",
    status: "active",
    parent_id: null,
    is_selector_active: true,
    is_landing_enabled: true,
    is_navigable: true,
    ...partial,
  } as TerritoryNode;
}

function renderNode(searchQuery: string, n: TerritoryNode = node({})) {
  return render(
    <TerritoryTreeNode
      node={n}
      groups={[]}
      groupMembers={new Map()}
      allLocations={[n]}
      depth={2}
      searchQuery={searchQuery}
      onToggleLocation={vi.fn()}
      onToggleGroup={vi.fn()}
      onEditGroup={vi.fn()}
      onToggleLocationFlag={vi.fn()}
      onToggleGroupFlag={vi.fn()}
      isToggling={false}
    />,
  );
}

describe("TerritoryTreeNode — busca sem acento/multi-termo (onda 334B)", () => {
  it("acha nó por termos fora de ordem e sem acento", () => {
    renderNode("cristovao sao");
    expect(screen.getByText("São Cristóvão")).toBeTruthy();
  });

  it("pai aparece quando filho casa a busca sem acento", () => {
    const child = node({});
    const parent = node({
      id: "city-1",
      name: "Salvador",
      slug: "salvador",
      type: "city",
      children: [child],
    });
    renderNode("cristovao sao", parent);
    expect(screen.getByText("Salvador")).toBeTruthy();
  });

  it("termo impesquisável falha fechado, sem listar o nó", () => {
    const { container } = renderNode("%%%");
    expect(screen.queryByText("São Cristóvão")).toBeNull();
    expect(container.textContent).not.toContain("São Cristóvão");
  });

  it("sem termo mostra o nó", () => {
    renderNode("");
    expect(screen.getByText("São Cristóvão")).toBeTruthy();
  });
});
