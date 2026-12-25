import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TerritoryIndicator } from "./TerritoryIndicator";

const asAny = (v: unknown): any => v;
const loc = (over: Record<string, unknown> = {}) => ({
  id: "loc-1",
  parent_id: "city-1",
  type: "district",
  slug: "pituba",
  name: "Pituba",
  full_name: "Pituba, Salvador, BA",
  geographic_path: "/br/ba/salvador/pituba",
  status: "active",
  metadata: {},
  created_at: "",
  updated_at: "",
  ...over,
});
const group = (over: Record<string, unknown> = {}) => ({
  id: "grp-1",
  slug: "orla",
  name: "Orla",
  description: null,
  anchor_city_id: "city-1",
  status: "active",
  metadata: {},
  created_at: "",
  updated_at: "",
  members: [loc(), loc({ id: "loc-2", name: "Barra", slug: "barra" })],
  ...over,
});

describe("TerritoryIndicator fail-closed (onda 324B)", () => {
  it("bairro ativo provado mantém nome e subtítulo", () => {
    render(<TerritoryIndicator resolved={asAny({ kind: "location", location: loc() })} variant="header" />);
    expect(screen.getByText("Pituba")).toBeTruthy();
    expect(screen.getByText("Bairro · Salvador, BA")).toBeTruthy();
  });

  it("cidade/estado não são afirmados como bairro", () => {
    const { rerender } = render(
      <TerritoryIndicator
        resolved={asAny({ kind: "location", location: loc({ type: "city", name: "Salvador", geographic_path: "/br/ba/salvador" }) })}
        variant="header"
      />,
    );
    expect(screen.getByText(/^Cidade/)).toBeTruthy();
    expect(screen.queryByText(/^Bairro/)).toBeNull();
    rerender(<TerritoryIndicator userLocation={asAny(loc({ type: "city", name: "Salvador" }))} variant="header" />);
    expect(screen.queryByText(/Seu Bairro/)).toBeNull();
    expect(screen.getAllByText(/Sua Cidade/).length).toBeGreaterThan(0);
  });

  it("nome em branco/não-string ou inativo nunca vira território nem 'todas'", () => {
    for (const bad of [loc({ name: "   " }), loc({ name: { x: 1 } }), loc({ status: "inactive" }), loc({ type: "planet" })]) {
      const { unmount } = render(
        <TerritoryIndicator resolved={asAny({ kind: "location", location: bad })} variant="header" />,
      );
      expect(screen.getByText("Território não identificado")).toBeTruthy();
      expect(screen.queryByText("Todas as localidades")).toBeNull();
      expect(document.body.textContent).not.toContain("[object Object]");
      unmount();
    }
  });

  it("kind desconhecido ou payload ausente não quebra nem inventa", () => {
    for (const bad of [{ kind: "city" }, { kind: "location" }, { kind: "group" }, { kind: "group", group: group({ members: "x" }) }, "pituba"]) {
      const { unmount } = render(<TerritoryIndicator resolved={asAny(bad)} variant="header" />);
      expect(screen.getByText("Território não identificado")).toBeTruthy();
      unmount();
    }
  });

  it("grupo conta só membros provados, únicos e ativos", () => {
    const members = [
      loc(),
      loc(), // duplicado
      loc({ id: "loc-2", name: "  " }),
      loc({ id: "loc-3", name: "Barra", status: "inactive" }),
      loc({ id: "loc-4", name: "Ondina" }),
      loc({ id: "loc-5", name: "Rio Vermelho" }),
      loc({ id: "loc-6", name: "Amaralina" }),
    ];
    render(<TerritoryIndicator resolved={asAny({ kind: "group", group: group({ members }) })} variant="header" />);
    expect(screen.getByText("Orla")).toBeTruthy();
    // 4 provados: Pituba, Ondina, Rio Vermelho + mais 1
    expect(screen.getByText(/Pituba, Ondina, Rio Vermelho e mais 1 bairros/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("Barra");
  });

  it("grupo inativo/sem nome não é apresentado como ativo", () => {
    render(<TerritoryIndicator resolved={asAny({ kind: "group", group: group({ status: "inactive" }) })} variant="header" />);
    expect(screen.getByText("Território não identificado")).toBeTruthy();
    expect(screen.queryByText("Orla")).toBeNull();
  });

  it("sem território (null) mantém 'Todas as localidades'; userLocation inválida não cai para resolved", () => {
    const { rerender } = render(<TerritoryIndicator resolved={null} variant="header" />);
    expect(screen.getByText("Todas as localidades")).toBeTruthy();
    rerender(
      <TerritoryIndicator
        userLocation={asAny(loc({ name: "" }))}
        resolved={asAny({ kind: "location", location: loc() })}
        variant="header"
      />,
    );
    expect(screen.getByText("Território não identificado")).toBeTruthy();
    expect(screen.queryByText("Pituba")).toBeNull();
  });

  it("cidade/UF deslocados do path público não são afirmados", () => {
    render(
      <TerritoryIndicator
        resolved={asAny({ kind: "location", location: loc({ geographic_path: "/ba/salvador/pituba" }) })}
        variant="header"
      />,
    );
    expect(document.body.textContent).not.toContain("SALVADOR");
    expect(document.body.textContent).not.toContain("Pituba, SALVADOR");
  });
});
