import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { AdminTerritoryAlertsSection } from "../AdminTerritoryAlertsSection";
import {
  detectSlugDuplicates,
  detectVisualDuplicates,
} from "../../utils/duplicateDetection";
import type { TerritoryNode } from "../types";

function node(partial: Partial<TerritoryNode>): TerritoryNode {
  return {
    id: "id-1",
    name: "Orla",
    slug: "orla",
    type: "neighborhood",
    status: "active",
    parent_id: null,
    is_selector_active: true,
    is_landing_enabled: false,
    is_navigable: true,
    ...partial,
  } as TerritoryNode;
}

describe("onda337 admin-painel: alertas de duplicados territoriais honestos", () => {
  it("slug duplicado sem duplicado visual nao inventa 0 nomes e exibe o slug", () => {
    render(
      <AdminTerritoryAlertsSection
        visualDuplicates={[]}
        slugDuplicates={[{ slug: "orla", count: 2 }]}
      />,
    );
    expect(screen.queryByText(/0 territ/)).toBeNull();
    expect(screen.queryByText(/nomes duplicados/)).toBeNull();
    expect(screen.getByText(/orla/)).toBeTruthy();
    expect(screen.getByText(/slugs duplicados/i)).toBeTruthy();
  });

  it("contagem visual e de grupos/territorios reais, nao de grupos como territorios", () => {
    render(
      <AdminTerritoryAlertsSection
        visualDuplicates={[
          {
            name: "Orla",
            type: "neighborhood",
            count: 3,
            locations: [node({ id: "a" }), node({ id: "b" }), node({ id: "c" })],
          },
        ]}
        slugDuplicates={[]}
      />,
    );
    expect(screen.queryByText(/Encontrados 1 territ/)).toBeNull();
    expect(screen.getByText(/3 territ/)).toBeTruthy();
  });

  it("sem duplicados nao renderiza alerta", () => {
    const { container } = render(
      <AdminTerritoryAlertsSection visualDuplicates={[]} slugDuplicates={[]} />,
    );
    expect(container.textContent).toBe("");
  });

  it("visual detecta caixa/espacos e nao conta o mesmo id duas vezes", () => {
    const dup = detectVisualDuplicates([
      node({ id: "a", name: " Orla  Norte " }),
      node({ id: "b", name: "orla norte" }),
      node({ id: "a", name: "Orla Norte" }),
    ]);
    expect(dup).toHaveLength(1);
    expect(dup[0].count).toBe(2);
    expect(
      detectVisualDuplicates([node({ id: "a" }), node({ id: "a" })]),
    ).toHaveLength(0);
    expect(
      detectVisualDuplicates([
        node({ id: "a", name: "  " }),
        node({ id: "b", name: "" }),
      ]),
    ).toHaveLength(0);
  });

  it("slug detecta caixa/espacos, ignora vazio e nao conta o mesmo id duas vezes", () => {
    expect(
      detectSlugDuplicates([
        node({ id: "a", slug: " Orla " }),
        node({ id: "b", slug: "orla" }),
        node({ id: "a", slug: "orla" }),
      ]),
    ).toEqual([{ slug: "orla", count: 2 }]);
    expect(
      detectSlugDuplicates([
        node({ id: "a", slug: "" }),
        node({ id: "b", slug: "  " }),
      ]),
    ).toEqual([]);
    expect(
      detectSlugDuplicates([node({ id: "a" }), node({ id: "a" })]),
    ).toEqual([]);
  });
});
