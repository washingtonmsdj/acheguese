import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminFiltersBar } from "./AdminFiltersBar";
import {
  resolveAdminFilterOptions,
  resolveAdminFilters,
} from "./AdminFiltersBar.model";

describe("AdminFiltersBar onda327 — filtro ativo nunca invisível", () => {
  it("valor fora da lista atual ganha opção sintética visível", () => {
    expect(
      resolveAdminFilterOptions(
        [{ label: "Pedido", value: "order" }],
        "legacy_type",
      ),
    ).toEqual([
      { label: "Pedido", value: "order" },
      { label: "legacy_type (fora da lista atual)", value: "legacy_type" },
    ]);
  });

  it("descarta value vazio (crash do Radix), sentinela e duplicadas", () => {
    expect(
      resolveAdminFilterOptions(
        [
          { label: "Vazio", value: "" },
          { label: "Colide", value: "__all__" },
          { label: "Pedido", value: "order" },
          { label: "Pedido bis", value: "order" },
        ],
        "",
      ),
    ).toEqual([{ label: "Pedido", value: "order" }]);
  });

  it("sem filtro ou com valor presente, não inventa opção", () => {
    const options = [{ label: "Pedido", value: "order" }];
    expect(resolveAdminFilterOptions(options, "")).toEqual(options);
    expect(resolveAdminFilterOptions(options, "order")).toEqual(options);
  });

  it("filtros com a mesma chave renderizam uma vez só", () => {
    const filter = { label: "Tipo", value: "type", options: [] };
    expect(resolveAdminFilters([filter, filter, { ...filter, value: "" }])).toEqual([
      filter,
    ]);
  });

  it("render: trigger mostra o filtro órfão, não o placeholder 'Todos'", () => {
    render(
      <AdminFiltersBar
        searchValue=""
        onSearchChange={vi.fn()}
        filters={[
          {
            label: "Tipo",
            value: "type",
            placeholder: "Todos os tipos",
            options: [
              { label: "Pedido", value: "order" },
              { label: "Sem valor", value: "" },
            ],
          },
          {
            label: "Tipo duplicado",
            value: "type",
            options: [{ label: "Pedido", value: "order" }],
          },
        ]}
        filterValues={{ type: "legacy_type" }}
        onFilterChange={vi.fn()}
      />,
    );

    expect(screen.getByText("legacy_type (fora da lista atual)")).toBeTruthy();
    expect(screen.queryByText("Todos os tipos")).toBeNull();
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
  });
});
