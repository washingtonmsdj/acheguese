import { describe, expect, it } from "vitest";

import { resolveGroupCounts, sanitizePostCount } from "../postCounts";

describe("resolveGroupCounts (onda 8, contrato da onda 10): contador de grupo fail-closed", () => {
  it("preserva members_count válido inteiro", () => {
    expect(resolveGroupCounts({ members_count: 42 })).toEqual({
      members_count: 42,
    });
  });

  it("negativo vira 0 (nunca '-3 membros')", () => {
    expect(resolveGroupCounts({ members_count: -3 })).toEqual({
      members_count: 0,
    });
  });

  it("fracionário vira inteiro por piso", () => {
    expect(resolveGroupCounts({ members_count: 2.9 })).toEqual({
      members_count: 2,
    });
  });

  it("NaN/Infinity viram 0 (NaN envenenava o selo de popular)", () => {
    expect(resolveGroupCounts({ members_count: Number.NaN })).toEqual({
      members_count: 0,
    });
  });

  it("ausência e tipos errados viram 0 sem inventar número", () => {
    expect(resolveGroupCounts({})).toEqual({ members_count: 0 });
    expect(
      resolveGroupCounts({
        members_count: null as unknown as number,
      }),
    ).toEqual({ members_count: 0 });
  });

  it("onda 10: posts_count aposentado — fonte com o campo não o devolve", () => {
    const resolved = resolveGroupCounts({
      members_count: 5,
      posts_count: 7,
    } as { members_count?: unknown });
    expect(resolved).toEqual({ members_count: 5 });
    expect(resolved).not.toHaveProperty("posts_count");
  });

  it("soma de membros da lista não é envenenada por uma linha suja", () => {
    const rows = [
      { members_count: 5 },
      { members_count: Number.NaN },
      { members_count: -2 },
      { members_count: 3.7 },
    ];
    const total = rows.reduce(
      (sum, row) => sum + sanitizePostCount(row.members_count),
      0,
    );
    expect(total).toBe(8);
  });
});
