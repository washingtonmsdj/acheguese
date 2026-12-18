import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 295B — irmãos de leitura de Vagas: erro != seção vazia.
 * getVagasUrgentes/Destaque/Relacionadas/ByEmpresa/getBairrosComVagas
 * engoliam qualquer falha e devolviam [] (seção some como se não
 * houvesse vaga/bairro); urgentes/destaque ainda tinham fallback
 * legado que rotulava vagas recentes como urgentes/em destaque
 * quando a coluna faltava. Agora o erro propaga p/ o consumidor
 * renderizar alerta + retry; ausência real segue [].
 */

const results: Array<{ data: unknown; error: unknown }> = [];
const orFilters: string[] = [];

function builder() {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "neq", "in", "order", "limit", "range"]) {
    b[m] = vi.fn(() => b);
  }
  b.or = vi.fn((f: string) => {
    orFilters.push(f);
    return b;
  });
  b.single = vi.fn(async () => results.shift() ?? { data: null, error: null });
  b.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(results.shift() ?? { data: [], error: null }).then(resolve);
  return b;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn(() => builder()) },
}));
vi.mock("@/core/analytics/services/PublicViewTrackingService", () => ({
  PublicViewTrackingService: {},
}));
vi.mock("@/core/engagement/services/ProfileSavedEntityService", () => ({
  ProfileSavedEntityService: {},
}));

import { VagasService } from "../VagasService";

const boom = { code: "57014", message: "timeout" };

beforeEach(() => {
  results.length = 0;
  orFilters.length = 0;
});

describe("onda295b — erro de leitura propaga, nunca vira []", () => {
  it.each([
    ["urgentes", () => VagasService.getVagasUrgentes("loc-1")],
    ["destaque", () => VagasService.getVagasDestaque("loc-1")],
    ["empresa", () => VagasService.getVagasByEmpresa("emp-1")],
    ["bairros", () => VagasService.getBairrosComVagas("loc-1")],
  ])("%s: falha da consulta rejeita", async (_nome, call) => {
    results.push({ data: null, error: boom });
    await expect(call()).rejects.toThrow("timeout");
  });

  it("urgentes: coluna ausente (42703) rejeita, sem fallback rotulando recentes", async () => {
    results.push({ data: null, error: { code: "42703", message: "column urgencia does not exist" } });
    await expect(VagasService.getVagasUrgentes("loc-1")).rejects.toThrow(/column urgencia does not exist/);
    expect(results).toHaveLength(0); // nenhuma segunda consulta de fallback
  });

  it("bairros: falha ao resolver locations rejeita", async () => {
    results.push(
      { data: [{ location_id: "bairro-1" }], error: null },
      { data: null, error: boom },
    );
    await expect(VagasService.getBairrosComVagas("loc-1")).rejects.toThrow("timeout");
  });

  it("relacionadas: falha ao ler a vaga-base rejeita; ausência real (PGRST116) é []", async () => {
    results.push({ data: null, error: boom });
    await expect(VagasService.getVagasRelacionadas("v1", "loc-1")).rejects.toThrow("timeout");
    results.push({ data: null, error: { code: "PGRST116", message: "no rows" } });
    await expect(VagasService.getVagasRelacionadas("v1", "loc-1")).resolves.toEqual([]);
  });

  it("relacionadas: falha na busca rejeita; tags nulas não quebram nem inventam critério", async () => {
    results.push(
      { data: { categoria: "vendas", tags: null }, error: null },
      { data: null, error: boom },
    );
    await expect(VagasService.getVagasRelacionadas("v1", "loc-1")).rejects.toThrow("timeout");
    expect(orFilters).toEqual(["categoria.eq.vendas"]);
  });

  it("relacionadas: sem categoria nem tags = [] sem consultar", async () => {
    results.push({ data: { categoria: null, tags: null }, error: null });
    await expect(VagasService.getVagasRelacionadas("v1", "loc-1")).resolves.toEqual([]);
    expect(orFilters).toEqual([]);
  });

  it("sucesso vazio continua [] (ausência honesta)", async () => {
    results.push({ data: [], error: null });
    await expect(VagasService.getVagasUrgentes("loc-1")).resolves.toEqual([]);
    results.push({ data: [], error: null });
    await expect(VagasService.getBairrosComVagas("loc-1")).resolves.toEqual([]);
  });
});
