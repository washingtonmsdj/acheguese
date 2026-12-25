import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 292B — admin de vagas (pausado, pre-flip): sucesso falso e
 * erro disfarcado de vazio.
 * Antes: (1) as 7 mutations devolvem boolean (false = nada gravou,
 * contrato da onda 8) mas a pagina ignorava o retorno no onSuccess
 * — toast.success sempre, onError morto; (2) getVagasExpirando
 * devolvia [] em qualquer falha e a aba afirmava "nenhuma vaga
 * expirando"; (3) stats/lista sem isError: falha virava cartoes
 * zerados e tabela vazia; (4) renovarVaga com dias <=0/NaN gravava
 * expires_at no passado/invalido com status published.
 */

const state = vi.hoisted(() => ({
  result: { data: [] as unknown, error: null as unknown },
  queries: 0,
  distributed: [] as string[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "update", "eq", "neq", "in", "or", "order", "range", "not", "gte", "lte"])
        b[m] = vi.fn(() => b);
      b.then = (r: (v: typeof state.result) => unknown) => {
        state.queries += 1;
        return Promise.resolve(state.result).then(r);
      };
      return b;
    }),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/work-opportunities/services/VagaPublicationDistributionService", () => ({
  VagaPublicationDistributionService: {
    distributePublishedVaga: vi.fn(async (id: string) => {
      state.distributed.push(id);
    }),
  },
}));

import { AdminVagasService } from "../AdminVagasService";

beforeEach(() => {
  state.result = { data: [], error: null };
  state.queries = 0;
  state.distributed = [];
});

describe("getVagasExpirando — erro != nenhuma expirando", () => {
  it("falha de leitura lanca, nao devolve []", async () => {
    state.result = { data: null, error: { message: "boom" } };
    await expect(AdminVagasService.getVagasExpirando(7)).rejects.toThrow(
      /falha ao ler as vagas/,
    );
  });

  it("leitura provada sem vencimento e [] legitimo", async () => {
    await expect(AdminVagasService.getVagasExpirando(7)).resolves.toEqual([]);
  });

  it("janela invalida recusa sem consultar", async () => {
    for (const days of [0, -1, Number.NaN, 1.5]) {
      await expect(AdminVagasService.getVagasExpirando(days)).rejects.toThrow(
        /Janela de vagas expirando e invalida/,
      );
    }
    expect(state.queries).toBe(0);
  });
});

describe("renovarVaga — periodo invalido nao nasce expirado", () => {
  it("dias <=0/NaN/fracao devolve false sem gravar nem distribuir", async () => {
    state.result = { data: [{ id: "v1" }], error: null };
    for (const days of [0, -30, Number.NaN, 2.5]) {
      await expect(AdminVagasService.renovarVaga("v1", days)).resolves.toBe(false);
    }
    expect(state.queries).toBe(0);
    expect(state.distributed).toEqual([]);
  });

  it("renovacao valida segue gravando e distribuindo", async () => {
    state.result = { data: [{ id: "v1" }], error: null };
    await expect(AdminVagasService.renovarVaga("v1", 30)).resolves.toBe(true);
    expect(state.distributed).toEqual(["v1"]);
  });
});

describe("AdminVagas (pagina) — false nao vira sucesso, erro tem retry", () => {
  const page = readFileSync("src/modules/admin/pages/AdminVagas.tsx", "utf8");

  it("as 7 mutations julgam o boolean antes do toast de sucesso", () => {
    expect(page.match(/onSuccess: \(ok: boolean\)/g)).toHaveLength(7);
    expect(page.match(/if \(!ok\) \{/g)).toHaveLength(7);
    expect(page).not.toContain("onSuccess: () => {");
  });

  it("stats, lista e expirando expoem isError com refetch", () => {
    for (const token of [
      "isErrorStats",
      "refetchStats",
      "isErrorVagas",
      "refetchVagas",
      "isErrorExpiring",
      "refetchExpiring",
      "isLoadingExpiring",
    ]) {
      expect(page).toContain(token);
    }
  });
});
