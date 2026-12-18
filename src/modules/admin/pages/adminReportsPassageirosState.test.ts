import { describe, expect, it } from "vitest";
import { resolveAdminReportsState } from "./adminReportsPassageirosState";

// Onda296a: a pagina de reports ignorava isError das duas queries —
// erro de leitura afirmava "Nenhum report encontrado" e escondia as
// estatisticas. Erro != vazio; vazio so com leitura provada.

const base = {
  reportsLoading: false,
  reportsError: false,
  filteredCount: 0,
  hasReports: false,
  statsLoading: false,
  statsError: false,
  hasStats: true,
};

describe("resolveAdminReportsState (onda296a)", () => {
  it("erro de leitura sem dado provado e erro, nunca fila vazia", () => {
    const state = resolveAdminReportsState({ ...base, reportsError: true });
    expect(state.list).toBe("error");
    expect(state.listStaleError).toBe(false);
  });

  it("vazio so com leitura provada e zero itens", () => {
    expect(resolveAdminReportsState(base).list).toBe("empty");
    expect(
      resolveAdminReportsState({ ...base, filteredCount: 2, hasReports: true }).list,
    ).toBe("ready");
  });

  it("carregando nao afirma vazio nem erro", () => {
    const state = resolveAdminReportsState({
      ...base,
      reportsLoading: true,
      reportsError: true,
    });
    expect(state.list).toBe("loading");
  });

  it("erro com lista antiga mantem a lista marcada como desatualizada", () => {
    const state = resolveAdminReportsState({
      ...base,
      reportsError: true,
      filteredCount: 3,
      hasReports: true,
    });
    expect(state.list).toBe("ready");
    expect(state.listStaleError).toBe(true);
  });

  it("erro de estatisticas sem dado e erro visivel, nao ausencia silenciosa", () => {
    const state = resolveAdminReportsState({
      ...base,
      statsError: true,
      hasStats: false,
    });
    expect(state.stats).toBe("error");
    expect(state.statsStaleError).toBe(false);
  });

  it("erro de estatisticas com dado antigo marca desatualizado", () => {
    const state = resolveAdminReportsState({ ...base, statsError: true });
    expect(state.stats).toBe("ready");
    expect(state.statsStaleError).toBe(true);
  });
});
