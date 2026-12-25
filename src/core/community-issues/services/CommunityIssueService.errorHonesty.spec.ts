import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 285B — problemas urbanos (Comunidade): erro de leitura ≠
// vazio/0/não-encontrado/não-apoia. Mesmo padrão corrigido em alertas
// (283B) e grupos (284B). Antes, toda leitura do CommunityIssueService
// engolia o erro do Supabase (return [] / 0 / null / false), então o
// useIssues (react-query) nunca entrava em isError e a UI afirmava
// "Nenhum problema registrado nesta regiao" numa falha de rede/RLS —
// falso vazio. Leituras relançam; vazio legítimo (sem território, zero
// linhas, registro ausente, sem apoio) continua vazio. Sem flip do
// módulo pausado (COMMUNITY_ISSUES_ENABLED intacto).

type QueryResult = {
  data: unknown;
  error: { message: string; code?: string } | null;
  count?: number | null;
};

let nextResult: QueryResult = { data: [], error: null, count: 0 };

function makeBuilder() {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "order", "limit"]) {
    builder[method] = () => builder;
  }
  builder.maybeSingle = () => Promise.resolve(nextResult);
  builder.then = (
    resolve: (value: QueryResult) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => Promise.resolve(nextResult).then(resolve, reject);
  return builder;
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: () => makeBuilder() },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { communityIssueService } from "./CommunityIssueService";

const DB_ERROR = { message: "permission denied", code: "42501" };
const PROFILE_ID = "00000000-0000-4000-8000-000000000001";
const ISSUE_ID = "00000000-0000-4000-8000-000000000002";

describe("CommunityIssueService — erro de leitura não vira vazio", () => {
  beforeEach(() => {
    nextResult = { data: null, error: DB_ERROR, count: null };
  });

  it("getIssues relança em vez de []", async () => {
    await expect(communityIssueService.getIssues({})).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("getByTerritory (location) relança em vez de []", async () => {
    await expect(
      communityIssueService.getByTerritory({
        scope: "location",
        location_id: "loc-1",
      } as never),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("getIssuesByProfile relança em vez de []", async () => {
    await expect(
      communityIssueService.getIssuesByProfile(PROFILE_ID),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("getCountByProfile relança em vez de 0", async () => {
    await expect(
      communityIssueService.getCountByProfile(PROFILE_ID),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("getIssueById relança em vez de null (não-encontrado falso)", async () => {
    await expect(communityIssueService.getIssueById(ISSUE_ID)).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("isSupporting relança em vez de false (não-apoia falso)", async () => {
    await expect(
      communityIssueService.isSupporting(ISSUE_ID, PROFILE_ID),
    ).rejects.toMatchObject({ code: "42501" });
  });
});

describe("CommunityIssueService — vazio legítimo preservado", () => {
  it("getIssues sem linhas resolve []", async () => {
    nextResult = { data: [], error: null, count: 0 };
    await expect(communityIssueService.getIssues({})).resolves.toEqual([]);
  });

  it("getByTerritory sem território resolve [] sem consultar", async () => {
    nextResult = { data: null, error: DB_ERROR, count: null };
    await expect(
      communityIssueService.getByTerritory({ scope: "none" } as never),
    ).resolves.toEqual([]);
  });

  it("getCountByProfile com count 0 resolve 0", async () => {
    nextResult = { data: null, error: null, count: 0 };
    await expect(
      communityIssueService.getCountByProfile(PROFILE_ID),
    ).resolves.toBe(0);
  });

  it("getIssueById ausente resolve null", async () => {
    nextResult = { data: null, error: null };
    await expect(communityIssueService.getIssueById(ISSUE_ID)).resolves.toBeNull();
  });

  it("isSupporting sem linha resolve false", async () => {
    nextResult = { data: null, error: null };
    await expect(
      communityIssueService.isSupporting(ISSUE_ID, PROFILE_ID),
    ).resolves.toBe(false);
  });
});
