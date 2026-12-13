import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLASSIFIED_QUERY_LIMITS } from "../../constants/query-limits";
import { JOB_QUERY_LIMITS } from "../../jobs/constants/query-limits";
import { normalizeClassifiedQueryLimit } from "../classifiedPagination";

/**
 * Onda 33 — contrato de limite das consultas de classificados.
 * searchClassifieds usava `options.limit ?? 20` cru e
 * getRecentClassifieds(limit = 10) passava o valor cru pro .limit():
 * NaN virava limit invalido (erro cru do PostgREST), negativo idem e
 * gigante baixava sem teto — e o modulo de consultas nao declarava
 * contrato nenhum (o PUBLIC_READ_LIMITS e de mapa/espacial). Os
 * padroes 20/10 sao os que o codigo ja usava; o teto 100 e o reuso
 * declarado do MAX_LIMIT do dominio de classificados
 * (JOB_QUERY_LIMITS, onda 32) — nenhum numero novo.
 */

describe("classifiedPagination onda33 — contrato declarado do modulo", () => {
  it("CLASSIFIED_QUERY_LIMITS declara SEARCH 20 / RECENT 10 / MAX 100", () => {
    expect(CLASSIFIED_QUERY_LIMITS.SEARCH_DEFAULT_LIMIT).toBe(20);
    expect(CLASSIFIED_QUERY_LIMITS.RECENT_DEFAULT_LIMIT).toBe(10);
    expect(CLASSIFIED_QUERY_LIMITS.MAX_LIMIT).toBe(100);
  });

  it("o teto e o reuso declarado do dominio (JOB_QUERY_LIMITS.MAX_LIMIT)", () => {
    expect(CLASSIFIED_QUERY_LIMITS.MAX_LIMIT).toBe(JOB_QUERY_LIMITS.MAX_LIMIT);
  });
});

describe("classifiedPagination onda33 — normalizeClassifiedQueryLimit", () => {
  it("ausente ou nao-finito volta pro padrao do metodo", () => {
    for (const sujo of [undefined, null, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(normalizeClassifiedQueryLimit(sujo, 20)).toBe(20);
      expect(normalizeClassifiedQueryLimit(sujo, 10)).toBe(10);
    }
    expect(normalizeClassifiedQueryLimit("20" as unknown as number, 20)).toBe(20);
    expect(normalizeClassifiedQueryLimit({} as unknown as number, 10)).toBe(10);
  });

  it("valor provado vale ele, fracionario truncado", () => {
    expect(normalizeClassifiedQueryLimit(1, 20)).toBe(1);
    expect(normalizeClassifiedQueryLimit(20, 20)).toBe(20);
    expect(normalizeClassifiedQueryLimit(7.9, 20)).toBe(7);
    expect(normalizeClassifiedQueryLimit(100, 10)).toBe(100);
  });

  it("zero e negativo sobem pro piso 1, nunca viram limit invalido", () => {
    expect(normalizeClassifiedQueryLimit(0, 20)).toBe(1);
    expect(normalizeClassifiedQueryLimit(-5, 10)).toBe(1);
    expect(normalizeClassifiedQueryLimit(-0.5, 20)).toBe(1);
  });

  it("gigante corta no teto declarado MAX_LIMIT", () => {
    expect(normalizeClassifiedQueryLimit(101, 20)).toBe(CLASSIFIED_QUERY_LIMITS.MAX_LIMIT);
    expect(normalizeClassifiedQueryLimit(100_000, 10)).toBe(CLASSIFIED_QUERY_LIMITS.MAX_LIMIT);
  });
});

describe("classifiedPagination onda33 — fiacao nas consultas", () => {
  const queries = readFileSync("src/core/classifieds/services/classifieds.queries.ts", "utf8");

  it("searchClassifieds julga o limit com o padrao de busca declarado", () => {
    expect(queries).toContain(
      "normalizeClassifiedQueryLimit(options.limit, CLASSIFIED_QUERY_LIMITS.SEARCH_DEFAULT_LIMIT)",
    );
    expect(queries).not.toContain(".limit(options.limit ?? 20)");
  });

  it("getRecentClassifieds julga o limit com o padrao de recentes declarado", () => {
    expect(queries).toContain("limit = CLASSIFIED_QUERY_LIMITS.RECENT_DEFAULT_LIMIT");
    expect(queries).toContain(
      "normalizeClassifiedQueryLimit(limit, CLASSIFIED_QUERY_LIMITS.RECENT_DEFAULT_LIMIT)",
    );
    expect(queries).not.toContain(".limit(limit)");
  });
});
