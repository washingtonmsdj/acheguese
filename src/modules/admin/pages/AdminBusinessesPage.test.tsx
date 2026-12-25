import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 281 (admin/empresas): a pagina so lia `data`/`isLoading` de
// useBusinesses, entao qualquer erro da consulta caia no ramo de lista
// vazia — "Nenhuma empresa encontrada" e contador 0, indistinguivel de
// filtro sem resultado. Erro tem de ser estado proprio, com retry.

const state = vi.hoisted(() => ({
  query: {} as Record<string, unknown>,
  refetch: vi.fn(),
}));

vi.mock("@/modules/admin/hooks/useAdmin", () => ({
  useBusinesses: () => state.query,
  useToggleBusinessStatus: () => ({ mutate: vi.fn() }),
}));

vi.mock("./AdminInstitutionScopes", () => ({
  default: () => null,
}));

import { AdminBusinessesPage } from "./AdminBusinessesPage";

beforeEach(() => {
  state.refetch = vi.fn();
});

describe("AdminBusinessesPage — erro nao e vazio (onda 281)", () => {
  it("erro mostra alerta com retry, nao 'nenhuma empresa'", () => {
    state.query = {
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("falha ao ler empresas"),
      refetch: state.refetch,
      isFetching: false,
    };

    render(<AdminBusinessesPage />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar as empresas.",
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "falha ao ler empresas",
    );
    expect(
      screen.queryByText("Nenhuma empresa encontrada"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Empresas (0)")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(state.refetch).toHaveBeenCalledTimes(1);
  });

  it("lista vazia sem erro continua sendo vazio, sem alerta", () => {
    state.query = {
      data: [],
      isLoading: false,
      isError: false,
      error: null,
      refetch: state.refetch,
      isFetching: false,
    };

    render(<AdminBusinessesPage />);

    expect(screen.getByText("Nenhuma empresa encontrada")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
