import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminTerritoryViewSection } from "../AdminTerritoryViewSection";
import { GroupsView } from "../../components/views/GroupsView";
import { LocationsView } from "../../components/views/LocationsView";
import type { TerritoryNode } from "../types";

function node(partial: Partial<TerritoryNode> & Pick<TerritoryNode, "id" | "name">): TerritoryNode {
  return {
    slug: partial.id,
    type: "neighborhood",
    status: "active",
    parent_id: null,
    is_selector_active: true,
    is_landing_enabled: false,
    is_navigable: false,
    ...partial,
  };
}

const city = node({ id: "ssa", name: "Salvador", type: "city" });
const orla = node({ id: "orla", name: "Orla Atlântica", parent_id: "ssa" });
const centro = node({ id: "centro", name: "Centro Histórico", parent_id: "ssa" });
const grupoOrla = node({
  id: "g-orla",
  name: "Grupo Orla",
  type: "territorial_group",
  parent_id: "ssa",
  member_ids: ["orla"],
});
const grupoCentro = node({
  id: "g-centro",
  name: "Grupo Centro",
  type: "territorial_group",
  parent_id: "ssa",
  member_ids: ["centro"],
});

function renderSection(type: "groups" | "locations", searchQuery: string) {
  return render(
    <AdminTerritoryViewSection
      filterState={{ active: null, type }}
      searchQuery={searchQuery}
      locations={[city, orla, centro]}
      groups={[grupoOrla, grupoCentro]}
      groupMembers={new Map()}
      isToggling={false}
      onToggleLocation={vi.fn()}
      onToggleGroup={vi.fn()}
      onToggleLocationFlag={vi.fn()}
      onToggleGroupFlag={vi.fn()}
      onEditGroup={vi.fn()}
    />,
  );
}

describe("Admin território — busca nas views grupos/localizações (onda 338)", () => {
  it("modo grupos: busca filtra por nome do grupo e contagem do banner acompanha", () => {
    renderSection("groups", "grupo orla");
    expect(screen.getByText("Grupo Orla")).toBeTruthy();
    expect(screen.queryByText("Grupo Centro")).toBeNull();
    expect(screen.getByText(/1 grupos/)).toBeTruthy();
  });

  it("modo grupos: busca por bairro membro encontra o grupo", () => {
    renderSection("groups", "centro histórico");
    expect(screen.getByText("Grupo Centro")).toBeTruthy();
    expect(screen.queryByText("Grupo Orla")).toBeNull();
  });

  it("modo localizações: busca filtra e nome da cidade-mãe mantém os bairros", () => {
    renderSection("locations", "salvador");
    expect(screen.getByText("Orla Atlântica")).toBeTruthy();
    expect(screen.getByText("Centro Histórico")).toBeTruthy();
  });

  it("modo localizações: busca sem resultado não vira 'nenhuma localização' genérico", () => {
    renderSection("locations", "xyz-inexistente");
    expect(screen.getByText(/nenhum resultado para a busca/i)).toBeTruthy();
    expect(screen.queryByText("Orla Atlântica")).toBeNull();
  });

  it("modo grupos: busca sem resultado é dita como busca, não como ausência de grupos", () => {
    renderSection("groups", "xyz-inexistente");
    expect(screen.getByText(/nenhum resultado para a busca/i)).toBeTruthy();
    expect(screen.queryByText(/nenhum grupo territorial encontrado/i)).toBeNull();
  });

  it("GroupsView: membros não resolvidos contam e são ditos, sem zero inventado", () => {
    const grupo = node({
      id: "g-x",
      name: "Grupo X",
      type: "territorial_group",
      parent_id: "ssa",
      member_ids: ["orla", "sumiu-1", "sumiu-2", "orla"],
    });
    render(
      <GroupsView
        groups={[grupo]}
        allLocations={[city, orla]}
        isToggling={false}
        onToggleGroup={vi.fn()}
        onEditGroup={vi.fn()}
        searchQuery=""
      />,
    );
    expect(screen.getByText(/3 bairros/)).toBeTruthy();
    expect(screen.getByText(/2 não localizado/)).toBeTruthy();
  });

  it("LocationsView: tipo fora do mapa conhecido não some da tela", () => {
    const estranho = node({ id: "reg", name: "Região Metropolitana", type: "territorial_group" });
    render(
      <LocationsView
        locations={[estranho]}
        allLocations={[estranho]}
        isToggling={false}
        onToggleLocation={vi.fn()}
        searchQuery=""
      />,
    );
    expect(screen.getByText("Região Metropolitana")).toBeTruthy();
    expect(screen.getByText(/outros tipos/i)).toBeTruthy();
  });
});
