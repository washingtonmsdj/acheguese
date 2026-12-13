import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { JOB_QUERY_LIMITS } from "../../constants/query-limits";
import { normalizeVagaQueryLimit, normalizeVagaQueryOffset } from "../vagaPagination";

/**
 * Onda 32 — paginacao das listagens de vagas (limit/offset).
 * O modulo declarava o contrato em JOB_QUERY_LIMITS (DEFAULT 20,
 * MAX 100) mas nenhum metodo o aplicava: getVagas montava o .range()
 * com limit/offset crus do chamador e urgentes/destaque/relacionadas/
 * empresa passavam o limit cru pro .limit(). NaN virava range/limit
 * invalido (erro cru do PostgREST), negativo idem, gigante baixava
 * sem teto — o MAX_LIMIT declarado era letra morta. Os chamadores
 * vivos passam constantes pequenas; o buraco era a fronteira
 * exportada do servico (mesma otica da lane de educacao, ondas 16-18).
 */

describe("vagaPagination onda32 — contrato declarado do modulo", () => {
  it("JOB_QUERY_LIMITS segue DEFAULT 20 / MAX 100", () => {
    expect(JOB_QUERY_LIMITS.DEFAULT_LIMIT).toBe(20);
    expect(JOB_QUERY_LIMITS.MAX_LIMIT).toBe(100);
  });
});

describe("vagaPagination onda32 — normalizeVagaQueryLimit", () => {
  it("ausente ou nao-finito volta pro padrao do metodo", () => {
    for (const sujo of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(normalizeVagaQueryLimit(sujo, 20)).toBe(20);
      expect(normalizeVagaQueryLimit(sujo, 5)).toBe(5);
    }
    expect(normalizeVagaQueryLimit("20" as unknown as number, 20)).toBe(20);
    expect(normalizeVagaQueryLimit({} as unknown as number, 6)).toBe(6);
  });

  it("valor provado vale ele, fracionario truncado", () => {
    expect(normalizeVagaQueryLimit(1, 20)).toBe(1);
    expect(normalizeVagaQueryLimit(20, 20)).toBe(20);
    expect(normalizeVagaQueryLimit(7.9, 20)).toBe(7);
    expect(normalizeVagaQueryLimit(100, 20)).toBe(100);
  });

  it("zero e negativo sobem pro piso 1, nunca viram limit invalido", () => {
    expect(normalizeVagaQueryLimit(0, 20)).toBe(1);
    expect(normalizeVagaQueryLimit(-5, 20)).toBe(1);
    expect(normalizeVagaQueryLimit(-0.5, 3)).toBe(1);
  });

  it("gigante corta no teto declarado MAX_LIMIT", () => {
    expect(normalizeVagaQueryLimit(101, 20)).toBe(JOB_QUERY_LIMITS.MAX_LIMIT);
    expect(normalizeVagaQueryLimit(100_000, 10)).toBe(JOB_QUERY_LIMITS.MAX_LIMIT);
  });
});

describe("vagaPagination onda32 — normalizeVagaQueryOffset", () => {
  it("ausente, nao-finito ou negativo volta pra 0", () => {
    for (const sujo of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, -1, -250]) {
      expect(normalizeVagaQueryOffset(sujo)).toBe(0);
    }
    expect(normalizeVagaQueryOffset("40" as unknown as number)).toBe(0);
  });

  it("valor provado vale ele, fracionario truncado", () => {
    expect(normalizeVagaQueryOffset(0)).toBe(0);
    expect(normalizeVagaQueryOffset(40)).toBe(40);
    expect(normalizeVagaQueryOffset(10.7)).toBe(10);
  });
});

describe("vagaPagination onda32 — fiacao no servico", () => {
  const service = readFileSync("src/core/classifieds/jobs/services/VagasService.ts", "utf8");

  it("getVagas julga limit e offset antes do range e usa os julgados no resultado", () => {
    expect(service).toContain("normalizeVagaQueryLimit(limit, this.DEFAULT_LIMIT)");
    expect(service).toContain("normalizeVagaQueryOffset(offset)");
    expect(service).toContain(".range(safeOffset, safeOffset + safeLimit - 1)");
    expect(service).toContain("hasMore: safeOffset + vagas.length < total");
    expect(service).toContain("page: Math.floor(safeOffset / safeLimit) + 1");
    expect(service).not.toContain(".range(offset, offset + limit - 1)");
  });

  it("listas simples julgam o limit com o padrao de cada metodo", () => {
    expect(service).toContain("normalizeVagaQueryLimit(limit, 5)");
    expect(service).toContain("normalizeVagaQueryLimit(limit, 6)");
    expect(service).toContain("normalizeVagaQueryLimit(limit, 3)");
    expect(service).toContain("normalizeVagaQueryLimit(limit, 10)");
    expect(service).not.toContain(".limit(limit)");
  });
});
