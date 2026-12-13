import { describe, expect, it } from "vitest";

import {
  resolvePollExpiry,
  resolvePollResults,
  sanitizeVoteCount,
} from "../pollMath";

describe("sanitizeVoteCount", () => {
  it("aceita inteiro finito >= 0 e trunca fracionário", () => {
    expect(sanitizeVoteCount(0)).toBe(0);
    expect(sanitizeVoteCount(7)).toBe(7);
    expect(sanitizeVoteCount(2.9)).toBe(2);
  });

  it("rejeita NaN, Infinity, negativo e não-número virando 0", () => {
    expect(sanitizeVoteCount(Number.NaN)).toBe(0);
    expect(sanitizeVoteCount(Number.POSITIVE_INFINITY)).toBe(0);
    expect(sanitizeVoteCount(-3)).toBe(0);
    expect(sanitizeVoteCount("5")).toBe(0);
    expect(sanitizeVoteCount(null)).toBe(0);
    expect(sanitizeVoteCount(undefined)).toBe(0);
  });
});

describe("resolvePollResults", () => {
  it("calcula percentuais a partir de votos limpos", () => {
    const results = resolvePollResults(
      [
        { id: "a", votes: 3 },
        { id: "b", votes: 1 },
      ],
      4,
    );
    expect(results.totalVotes).toBe(4);
    expect(results.options.map((o) => o.percentage)).toEqual([75, 25]);
  });

  it("total menor que a soma das opções não gera percentual > 100", () => {
    const results = resolvePollResults(
      [
        { id: "a", votes: 6 },
        { id: "b", votes: 6 },
      ],
      4,
    );
    // denominador efetivo = soma (12), nunca o total sujo (4)
    expect(results.totalVotes).toBe(12);
    expect(results.options.map((o) => o.percentage)).toEqual([50, 50]);
  });

  it("votos negativos/NaN viram 0 e total NaN cai pra soma", () => {
    const results = resolvePollResults(
      [
        { id: "a", votes: -5 },
        { id: "b", votes: Number.NaN },
        { id: "c", votes: 2 },
      ],
      Number.NaN,
    );
    expect(results.totalVotes).toBe(2);
    expect(results.options.map((o) => o.votes)).toEqual([0, 0, 2]);
    expect(results.options.map((o) => o.percentage)).toEqual([0, 0, 100]);
  });

  it("sem votos, percentual é 0 (nunca NaN)", () => {
    const results = resolvePollResults(
      [
        { id: "a", votes: 0 },
        { id: "b", votes: 0 },
      ],
      0,
    );
    expect(results.totalVotes).toBe(0);
    expect(results.options.map((o) => o.percentage)).toEqual([0, 0]);
  });
});

describe("resolvePollExpiry", () => {
  const now = new Date("2026-12-12T12:00:00.000Z");

  it("sem data declarada: sem prazo, não encerrada", () => {
    const expiry = resolvePollExpiry(undefined, undefined, now);
    expect(expiry.hasDeadline).toBe(false);
    expect(expiry.expired).toBe(false);
    expect(expiry.endDate).toBeNull();
  });

  it("data inválida encerra (fail-closed)", () => {
    const expiry = resolvePollExpiry("nao-e-uma-data", undefined, now);
    expect(expiry.hasDeadline).toBe(true);
    expect(expiry.expired).toBe(true);
    expect(expiry.endDate).toBeNull();
  });

  it("data passada encerra e data futura mantém aberta", () => {
    expect(
      resolvePollExpiry("2026-12-11T12:00:00.000Z", undefined, now).expired,
    ).toBe(true);
    const future = resolvePollExpiry("2026-12-13T12:00:00.000Z", undefined, now);
    expect(future.expired).toBe(false);
    expect(future.endDate?.toISOString()).toBe("2026-12-13T12:00:00.000Z");
  });

  it("cai pra ends_at quando expires_at está vazio", () => {
    const expiry = resolvePollExpiry("", "2026-12-13T12:00:00.000Z", now);
    expect(expiry.hasDeadline).toBe(true);
    expect(expiry.expired).toBe(false);
  });
});
