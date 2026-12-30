import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { TerritoryNode } from "../../sections/types";
import { HierarchyView } from "./HierarchyView";
import { deriveHierarchyViewState } from "./HierarchyView.model";

function node(partial: Partial<TerritoryNode> & { id: string; name: string }): TerritoryNode {
  return {
    slug: partial.id,
    type: "city",
    status: "active",
    parent_id: null,
    is_selector_active: true,
    is_landing_enabled: true,
    is_navigable: true,
    ...partial,
  };
}

const bairro = node({ id: "pituba", name: "Pituba", type: "district", parent_id: "salvador" });
const cidade = node({ id: "salvador", name: "Salvador", type: "city", parent_id: "bahia", children: [bairro] });
const estado = node({ id: "bahia", name: "Bahia", type: "state", children: [cidade] });
const grupoAncorado = node({ id: "orla", name: "Orla", type: "territorial_group", parent_id: "salvador", member_ids: ["pituba"] });
const grupoOrfao = node({ id: "sem-ancora", name: "Grupo Sem Âncora", type: "territorial_group", parent_id: "cidade-fora-da-leitura" });
const allLocations = [estado, cidade, bairro];

function state(searchQuery: string, tree: TerritoryNode[] = [estado], groups: TerritoryNode[] = [grupoAncorado]) {
  return deriveHierarchyViewState({ tree, groups, allLocations, searchQuery });
}

function renderView(props: Partial<Parameters<typeof HierarchyView>[0]> = {}) {
  return render(
    <HierarchyView
      tree={[estado]}
      groups={[grupoAncorado]}
      groupMembers={new Map()}
      allLocations={allLocations}
      searchQuery=""
      isToggling={false}
      onToggleLocation={vi.fn()}
      onToggleGroup={vi.fn()}
      onEditGroup={vi.fn()}
      onToggleLocationFlag={vi.fn()}
      onToggleGroupFlag={vi.fn()}
      {...props}
    />,
  );
}

describe("HierarchyView.model (onda 342A)", () => {
  it("busca sem resultado é search-empty, não árvore pronta em branco", () => {
    expect(state("xyz-inexistente").kind).toBe("search-empty");
    expect(state("   ").kind).toBe("ready");
    expect(state("´").kind).toBe("search-empty");
  });

  it("busca alcança neto e ignora acento (SSOT matchesNearbySearch)", () => {
    expect(state("pituba").kind).toBe("ready");
    expect(state("sao salvador").kind).toBe("search-empty");
    expect(state("grupo sem ancora", [estado], [grupoOrfao]).kind).toBe("ready");
  });

  it("grupo sem âncora nesta leitura é reportado uma vez; ancorado não", () => {
    const s = state("", [estado], [grupoAncorado, grupoOrfao, grupoOrfao]);
    expect(s.orphanGroups.map((g) => g.id)).toEqual(["sem-ancora"]);
  });

  it("na busca, órfão que não casa não vira aviso nem mascara o vazio", () => {
    const s = state("xyz-inexistente", [estado], [grupoOrfao]);
    expect(s.kind).toBe("search-empty");
    expect(s.orphanGroups).toEqual([]);
  });

  it("vazio de verdade ≠ árvore vazia com grupo órfão", () => {
    expect(state("pituba", [], []).kind).toBe("empty");
    const s = state("", [], [grupoOrfao]);
    expect(s.kind).toBe("ready");
    expect(s.orphanGroups).toHaveLength(1);
  });
});

describe("HierarchyView render (onda 342A)", () => {
  it("busca sem resultado diz a busca, sem afirmar território vazio nem legenda", () => {
    renderView({ searchQuery: "xyz-inexistente" });
    expect(screen.getByText(/Nenhum território encontrado para/)).toBeTruthy();
    expect(screen.queryByText("Nenhuma localização encontrada")).toBeNull();
    expect(screen.queryByText("Seletor")).toBeNull();
  });

  it("grupo órfão aparece em aviso com nome, mesmo com árvore vazia", () => {
    renderView({ tree: [], groups: [grupoOrfao] });
    expect(screen.getByRole("alert").textContent).toContain("Grupo Sem Âncora");
    expect(screen.queryByText("Nenhuma localização encontrada")).toBeNull();
  });

  it("leitura normal renderiza a árvore sem aviso", () => {
    renderView();
    expect(screen.getByText("Bahia")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
