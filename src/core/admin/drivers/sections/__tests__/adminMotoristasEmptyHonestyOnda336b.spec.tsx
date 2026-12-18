import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AdminMotoristasEmptySection } from "../AdminMotoristasEmptySection";
import { AdminMotoristasFiltersSection } from "../AdminMotoristasFiltersSection";
import type { FilterStatus } from "../types";

describe("AdminMotoristasEmptySection (onda336b)", () => {
  it("vazio por busca é atribuído à busca, não ao status, e oferece limpar", () => {
    const onClearSearch = vi.fn();
    render(
      <AdminMotoristasEmptySection
        filter="pending"
        search="  XYZ-9999 "
        onClearSearch={onClearSearch}
      />,
    );
    expect(
      screen.getByText('Nenhum motorista entre os pendentes corresponde à busca "XYZ-9999".'),
    ).toBeTruthy();
    expect(screen.queryByText(/Não há motoristas/)).toBeNull();
    expect(screen.queryByText(/pending/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    expect(onClearSearch).toHaveBeenCalledTimes(1);
  });

  it("busca sem filtro não afirma ausência de cadastro", () => {
    render(
      <AdminMotoristasEmptySection filter="all" search="ninguém" onClearSearch={vi.fn()} />,
    );
    expect(screen.getByText('Nenhum motorista corresponde à busca "ninguém".')).toBeTruthy();
    expect(screen.queryByText(/cadastrados/)).toBeNull();
  });

  it("sem busca, filtro usa rótulo PT e 'all' afirma cadastro vazio", () => {
    const { rerender } = render(
      <AdminMotoristasEmptySection filter="rejected" search="   " onClearSearch={vi.fn()} />,
    );
    expect(screen.getByText("Não há motoristas rejeitados.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Limpar busca" })).toBeNull();
    rerender(
      <AdminMotoristasEmptySection filter="all" search="" onClearSearch={vi.fn()} />,
    );
    expect(screen.getByText("Não há motoristas cadastrados.")).toBeTruthy();
  });

  it("filtro fora do contrato não vaza código interno", () => {
    render(
      <AdminMotoristasEmptySection
        filter={"suspended" as FilterStatus}
        search=""
        onClearSearch={vi.fn()}
      />,
    );
    expect(
      screen.getByText("Nenhum motorista encontrado para o filtro selecionado."),
    ).toBeTruthy();
    expect(screen.queryByText(/suspended/)).toBeNull();
  });
});

describe("AdminMotoristasFiltersSection (onda336b)", () => {
  it("expõe filtro ativo e busca rotulada; clique emite a chave do domínio", () => {
    const onFilterChange = vi.fn();
    render(
      <AdminMotoristasFiltersSection
        filter="approved"
        onFilterChange={onFilterChange}
        search=""
        onSearchChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Aprovados" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Pendentes" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByLabelText("Buscar motorista por nome ou placa")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pendentes" }));
    expect(onFilterChange).toHaveBeenCalledWith("pending");
  });
});
