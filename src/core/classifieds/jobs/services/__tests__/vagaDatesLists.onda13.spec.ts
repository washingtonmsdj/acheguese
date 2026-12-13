import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { mapRowToCandidatura, mapRowToVaga } from "../vagas.mapper";
import {
  sanitizeRequiredVagaDate,
  sanitizeStringList,
  sanitizeVagaDate,
} from "../vagaQuantityExpiry";

/**
 * Onda 13 — as demais datas e as listas de textos da vaga.
 * A onda 10 saneou so o expires_at; published_at/closed_at/responded_at
 * e created_at/updated_at (mapper unico e mapper do admin) ainda viravam
 * Invalid Date, e tags/beneficios/requisitos passavam com cast cru
 * (numero/objeto/null dentro do array quebrava a renderizacao).
 */

const base = {
  id: "v1",
  slug: "ajudante",
  titulo: "Ajudante",
  empresa_nome: "Oficina",
  owner_profile_id: "p1",
  location_id: "l1",
  categoria: "servicos",
  status: "published",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
};

describe("vagaDatesLists onda13 — datas opcionais", () => {
  it("published_at/closed_at invalidos viram ausencia, nunca Invalid Date", () => {
    const vaga = mapRowToVaga({ ...base, published_at: "nao-e-data", closed_at: "32/13/2026" });
    expect(vaga.publishedAt).toBeUndefined();
    expect(vaga.closedAt).toBeUndefined();
  });

  it("published_at valido vira Date valida", () => {
    const vaga = mapRowToVaga({ ...base, published_at: "2026-01-03T00:00:00Z" });
    expect(vaga.publishedAt).toBeInstanceOf(Date);
    expect(Number.isNaN(vaga.publishedAt!.getTime())).toBe(false);
  });

  it("responded_at invalido da candidatura vira ausencia", () => {
    const cand = mapRowToCandidatura({
      id: "c1",
      vaga_id: "v1",
      status: "viewed",
      responded_at: "lixo",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    });
    expect(cand.respondedAt).toBeUndefined();
  });

  it("sanitizeVagaDate recusa Invalid Date, numero e string vazia", () => {
    expect(sanitizeVagaDate(new Date("lixo"))).toBeUndefined();
    expect(sanitizeVagaDate(1700000000000)).toBeUndefined();
    expect(sanitizeVagaDate("   ")).toBeUndefined();
    expect(sanitizeVagaDate(null)).toBeUndefined();
  });
});

describe("vagaDatesLists onda13 — datas obrigatorias", () => {
  it("created_at invalido usa a irma valida (updated_at), nunca agora nem Invalid Date", () => {
    const vaga = mapRowToVaga({ ...base, created_at: "lixo" });
    expect(vaga.createdAt.getTime()).toBe(new Date("2026-01-02T00:00:00Z").getTime());
    expect(Number.isNaN(vaga.createdAt.getTime())).toBe(false);
  });

  it("sem nenhuma data valida, cai pra epoch 0 (a mais antiga, nunca 'nova')", () => {
    const vaga = mapRowToVaga({ ...base, created_at: "lixo", updated_at: null, published_at: "lixo" });
    expect(vaga.createdAt.getTime()).toBe(0);
    expect(vaga.updatedAt.getTime()).toBe(0);
  });

  it("sanitizeRequiredVagaDate preserva a primeira valida", () => {
    expect(
      sanitizeRequiredVagaDate("2026-05-01T00:00:00Z", "2026-01-01T00:00:00Z").getTime(),
    ).toBe(new Date("2026-05-01T00:00:00Z").getTime());
  });
});

describe("vagaDatesLists onda13 — listas de textos", () => {
  it("tags so com strings: trim, sem vazias, sem duplicadas, sem nao-strings", () => {
    const vaga = mapRowToVaga({
      ...base,
      tags: [" moto ", "moto", "", "  ", 42, null, { x: 1 }, "entrega"],
    });
    expect(vaga.tags).toEqual(["moto", "entrega"]);
  });

  it("beneficios/requisitos/diferenciais/responsabilidades seguem o mesmo contrato", () => {
    const vaga = mapRowToVaga({
      ...base,
      beneficios: ["VR", 7],
      requisitos: "nao-e-lista",
      diferenciais: [null],
      responsabilidades: [" caixa ", "caixa"],
    });
    expect(vaga.beneficios).toEqual(["VR"]);
    expect(vaga.requisitos).toEqual([]);
    expect(vaga.diferenciais).toEqual([]);
    expect(vaga.responsabilidades).toEqual(["caixa"]);
  });

  it("sanitizeStringList de nao-array e []", () => {
    expect(sanitizeStringList(undefined)).toEqual([]);
    expect(sanitizeStringList("texto")).toEqual([]);
  });
});

describe("vagaDatesLists onda13 — fiacao", () => {
  it("mapper do admin usa os mesmos contratos (sem new Date cru nas datas da linha)", () => {
    const admin = readFileSync("src/core/admin/services/AdminVagasService.ts", "utf8");
    expect(admin).toContain("sanitizeRequiredVagaDate(row.created_at");
    expect(admin).toContain("sanitizeVagaDate(row.published_at)");
    expect(admin).toContain("sanitizeStringList(row.tags)");
    expect(admin).not.toContain("new Date(row.created_at)");
    expect(admin).not.toContain("new Date(row.published_at)");
  });

  it("mapper unico nao volta ao cast cru de listas nem ao new Date(String(raw)", () => {
    const mapper = readFileSync("src/core/classifieds/jobs/services/vagas.mapper.ts", "utf8");
    expect(mapper).not.toContain("as string[]");
    expect(mapper).not.toContain("new Date(String(raw");
  });
});
