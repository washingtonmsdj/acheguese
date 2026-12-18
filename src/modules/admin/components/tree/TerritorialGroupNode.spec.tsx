import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { TerritorialGroupNode } from "./TerritorialGroupNode";
import { deriveTerritorialGroupNodeState } from "./TerritorialGroupNode.model";
import type { TerritoryNode } from "../../sections/types";

const locations = [
  { id: "loc-1", name: "Orla" },
  { id: "loc-2", name: "Centro" },
];

function group(overrides: Partial<TerritoryNode> = {}): TerritoryNode {
  return {
    id: "grp-1",
    name: "Grupo Orla",
    slug: "grupo-orla",
    type: "territorial_group",
    status: "active",
    parent_id: null,
    is_selector_active: false,
    is_landing_enabled: false,
    is_navigable: false,
    ...overrides,
  };
}

function renderNode(node: TerritoryNode) {
  return render(
    <TerritorialGroupNode
      group={node}
      allLocations={locations as TerritoryNode[]}
      depth={0}
      onToggleGroup={vi.fn()}
      onEditGroup={vi.fn()}
      onToggleGroupFlag={vi.fn()}
      isToggling={false}
    />,
  );
}

describe("deriveTerritorialGroupNodeState (onda 339A)", () => {
  it("membro não resolvido não some nem vira 0 bairros", () => {
    const state = deriveTerritorialGroupNodeState(
      { status: "active", member_ids: ["loc-1", "loc-sumida"] },
      locations,
    );
    expect(state.memberNames).toEqual(["Orla"]);
    expect(state.unresolvedCount).toBe(1);
    expect(state.memberCount).toBe(2);
    expect(state.memberCountLabel).toBe("2 bairros");
  });

  it("sem member_ids e sem member_count válido é não informado, nunca 0", () => {
    for (const member_count of [undefined, null, Number.NaN, -1, 1.5]) {
      const state = deriveTerritorialGroupNodeState(
        { status: "active", member_count },
        locations,
      );
      expect(state.memberCount).toBeNull();
      expect(state.memberCountLabel).toBe("Bairros não informados");
    }
  });

  it("lista vazia confirmada é 0 e member_count válido sozinho é usado", () => {
    expect(
      deriveTerritorialGroupNodeState(
        { status: "active", member_ids: [] },
        locations,
      ).memberCountLabel,
    ).toBe("0 bairros");
    expect(
      deriveTerritorialGroupNodeState(
        { status: "active", member_count: 1 },
        locations,
      ).memberCountLabel,
    ).toBe("1 bairro");
  });

  it("id duplicado não infla a contagem e divergência declarada é sinalizada", () => {
    const state = deriveTerritorialGroupNodeState(
      { status: "active", member_ids: ["loc-1", "loc-1", "loc-2"], member_count: 5 },
      locations,
    );
    expect(state.memberCount).toBe(2);
    expect(state.memberNames).toEqual(["Centro", "Orla"]);
    expect(state.declaredCountDiverges).toBe(true);
  });

  it("pending é Pendente, fora do contrato é desconhecido e só active alterna", () => {
    expect(
      deriveTerritorialGroupNodeState({ status: "pending" }, locations),
    ).toMatchObject({ statusLabel: "Pendente", canToggle: false });
    expect(
      deriveTerritorialGroupNodeState({ status: "archived" }, locations),
    ).toMatchObject({ statusLabel: "Status desconhecido", canToggle: false });
    expect(
      deriveTerritorialGroupNodeState({ status: "inactive" }, locations),
    ).toMatchObject({ statusLabel: "Inativo", canToggle: false });
    expect(
      deriveTerritorialGroupNodeState({ status: "active" }, locations),
    ).toMatchObject({ statusLabel: null, canToggle: true });
  });
});

describe("TerritorialGroupNode (onda 339A)", () => {
  it("exibe não localizado e Pendente, com toggles travados", async () => {
    const user = userEvent.setup();
    renderNode(
      group({ status: "pending", member_ids: ["loc-1", "loc-sumida"] }),
    );

    expect(screen.getByText("2 bairros")).toBeTruthy();
    expect(screen.getByText("1 não localizado")).toBeTruthy();
    expect(screen.getByText("Pendente")).toBeTruthy();
    expect(screen.queryByText("Inativo")).toBeNull();
    for (const toggle of screen.getAllByRole("switch")) {
      expect((toggle as HTMLButtonElement).disabled).toBe(true);
    }

    const [expand] = screen.getAllByRole("button");
    await user.click(expand);
    expect(screen.getByText(/não\s+foi localizado/)).toBeTruthy();
    expect(screen.getAllByText("Orla").length).toBeGreaterThan(0);
  });

  it("sem leitura de membros não inventa 0 bairros", () => {
    renderNode(group());
    expect(screen.getByText("Bairros não informados")).toBeTruthy();
    expect(screen.queryByText("0 bairros")).toBeNull();
  });
});
