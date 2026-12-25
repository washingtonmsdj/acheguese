import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 279: AdminCommunityInterestService tinha sanitizador local
// divergente do SSOT (replace /[%_,]/) — não tirava `*` (alias de
// `%` no PostgREST) nem os separadores do .or(), e o territoryPath
// ia cru para o ilike de prefixo. Buscar "*" alargava o filtro
// para todos os registros. Contrato: busca e prefixo passam pelo
// SSOT sqlSanitization; termo só de wildcards não gera filtro
// curinga.

const calls = vi.hoisted(() => ({
  or: [] as string[],
  ilike: [] as Array<[string, string]>,
}));

vi.mock("@/integrations/supabase", () => {
  const builder: Record<string, unknown> = {};
  for (const method of [
    "select",
    "eq",
    "gte",
    "lte",
    "order",
    "range",
    "limit",
    "update",
  ]) {
    builder[method] = () => builder;
  }
  builder.or = (filter: string) => {
    calls.or.push(filter);
    return builder;
  };
  builder.ilike = (column: string, pattern: string) => {
    calls.ilike.push([column, pattern]);
    return builder;
  };
  builder.then = (
    resolve: (value: { data: unknown[]; error: null; count: number }) => void,
  ) => resolve({ data: [], error: null, count: 0 });
  return { supabase: { from: () => builder } };
});

import { adminCommunityInterestService } from "../AdminCommunityInterestService";

describe("AdminCommunityInterestService busca sem wildcard (onda 279)", () => {
  beforeEach(() => {
    calls.or.length = 0;
    calls.ilike.length = 0;
  });

  it("remove * da busca em vez de virar curinga PostgREST", async () => {
    await adminCommunityInterestService.list({ search: "m*ria" });
    expect(calls.or).toHaveLength(1);
    expect(calls.or[0]).toContain("full_name.ilike.%mria%");
    expect(calls.or[0]).not.toContain("*");
  });

  it("busca só de wildcards não gera filtro .or curinga", async () => {
    await adminCommunityInterestService.list({ search: "*%_" });
    expect(calls.or).toHaveLength(0);
  });

  it("separadores do .or() na busca não injetam cláusula nova", async () => {
    await adminCommunityInterestService.list({
      search: "ana),email.ilike.*",
    });
    expect(calls.or).toHaveLength(1);
    expect(calls.or[0]).not.toContain("*");
    expect(calls.or[0]).not.toContain("),");
  });

  it("territoryPath passa pelo SSOT antes do ilike de prefixo", async () => {
    await adminCommunityInterestService.list({
      territoryPath: "/ba/salvador/*",
    });
    expect(calls.ilike).toEqual([["territory_path", "/ba/salvador/%"]]);
  });

  it("territoryPath só de wildcard não gera ilike curinga", async () => {
    await adminCommunityInterestService.list({ territoryPath: "*" });
    expect(calls.ilike).toHaveLength(0);
  });
});
