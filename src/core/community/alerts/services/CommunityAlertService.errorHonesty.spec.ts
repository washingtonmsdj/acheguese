import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 283B — alertas comunitários: erro de leitura ≠ vazio/0/não-encontrado.
// Antes, toda leitura do CommunityAlertService engolia o erro do Supabase
// (return [] / 0 / null), então os hooks react-query nunca entravam em
// isError e a UI afirmava "Nenhum alerta ativo nesta região" numa falha
// de rede/RLS — falso vazio num feed de segurança. Leituras relançam;
// vazio legítimo (sem território / zero linhas) continua vazio.

type QueryResult = {
  data: unknown;
  error: { message: string; code?: string } | null;
  count?: number | null;
};

let nextResult: QueryResult = { data: [], error: null, count: 0 };

function makeBuilder() {
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "order", "limit", "not", "is", "gte", "lte"]) {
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

import { communityAlertService } from "./CommunityAlertService";

const DB_ERROR = { message: "permission denied", code: "42501" };

describe("CommunityAlertService — erro de leitura não vira vazio", () => {
  beforeEach(() => {
    nextResult = { data: null, error: DB_ERROR, count: null };
  });

  it("getAlerts relança em vez de []", async () => {
    await expect(communityAlertService.getAlerts({})).rejects.toMatchObject({
      message: "permission denied",
    });
  });

  it("getByTerritory relança em vez de []", async () => {
    await expect(
      communityAlertService.getByTerritory({
        scope: "location",
        location_id: "loc-1",
      } as never),
    ).rejects.toMatchObject({ message: "permission denied" });
  });

  it("getBySpatialRadius relança em vez de []", async () => {
    await expect(
      communityAlertService.getBySpatialRadius([-12.97, -38.5], 5_000),
    ).rejects.toMatchObject({ message: "permission denied" });
  });

  it("getAlertsByProfile relança em vez de []", async () => {
    await expect(
      communityAlertService.getAlertsByProfile("profile-1"),
    ).rejects.toMatchObject({ message: "permission denied" });
  });

  it("getAlertById relança em vez de null (erro ≠ não-encontrado)", async () => {
    await expect(
      communityAlertService.getAlertById("alert-1"),
    ).rejects.toMatchObject({ message: "permission denied" });
  });

  it("getCountByProfile relança em vez de 0", async () => {
    await expect(
      communityAlertService.getCountByProfile("profile-1"),
    ).rejects.toMatchObject({ message: "permission denied" });
  });

  it("vazio legítimo continua vazio: zero linhas sem erro", async () => {
    nextResult = { data: [], error: null, count: 0 };
    await expect(communityAlertService.getAlerts({})).resolves.toEqual([]);
    await expect(
      communityAlertService.getCountByProfile("profile-1"),
    ).resolves.toBe(0);
  });

  it("não-encontrado legítimo continua null: maybeSingle sem linha e sem erro", async () => {
    nextResult = { data: null, error: null };
    await expect(
      communityAlertService.getAlertById("alert-404"),
    ).resolves.toBeNull();
  });

  it("sem território continua fail-closed [] sem consultar", async () => {
    await expect(
      communityAlertService.getByTerritory({ scope: "none" } as never),
    ).resolves.toEqual([]);
    await expect(
      communityAlertService.getBySpatialRadius([-12.97, -38.5], 5_000, {
        territoryFilter: { scope: "none" } as never,
      }),
    ).resolves.toEqual([]);
  });
});
