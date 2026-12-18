import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 318B — Comunidade-2: erro de leitura de alertas ≠ "nenhum alerta".
// getAlerts/getBySpatialRadius devolviam [] em qualquer falha e a seção
// afirmava "Nenhum alerta ativo nesta região" com o banco fora do ar.

const db = vi.hoisted(() => ({
  result: { data: [] as unknown, error: null as unknown, count: 0 as number | null },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "order", "limit", "eq", "in", "not", "is", "gte", "lte"]) {
        chain[m] = () => chain;
      }
      chain.maybeSingle = () =>
        Promise.resolve({ data: db.result.data, error: db.result.error });
      chain.then = (
        resolve: (v: unknown) => unknown,
        reject?: (e: unknown) => unknown,
      ) => Promise.resolve(db.result).then(resolve, reject);
      return chain;
    },
    rpc: vi.fn(),
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

vi.mock("@/core/community/services/CommunityRpcService", () => ({
  CommunityRpcService: { createAlert: vi.fn() },
}));

import { communityAlertService } from "./CommunityAlertService";

const dbError = { code: "57014", message: "statement timeout" };

describe("CommunityAlertService — leituras honestas (onda 318B)", () => {
  beforeEach(() => {
    db.result = { data: [], error: null, count: 0 };
  });

  it("getAlerts: erro do banco propaga, não vira lista vazia", async () => {
    db.result = { data: null, error: dbError, count: null };
    await expect(communityAlertService.getAlerts({})).rejects.toEqual(dbError);
  });

  it("getAlerts: vazio legítimo continua vazio", async () => {
    await expect(communityAlertService.getAlerts({})).resolves.toEqual([]);
  });

  it("getBySpatialRadius: erro propaga (mapa não afirma região sem alerta)", async () => {
    db.result = { data: null, error: dbError, count: null };
    await expect(
      communityAlertService.getBySpatialRadius([-12.97, -38.5], 2000),
    ).rejects.toEqual(dbError);
  });

  it("getAlertById: erro propaga, null só para ausente de verdade", async () => {
    db.result = { data: null, error: dbError, count: null };
    await expect(communityAlertService.getAlertById("a-1")).rejects.toEqual(dbError);
    db.result = { data: null, error: null, count: null };
    await expect(communityAlertService.getAlertById("a-1")).resolves.toBeNull();
  });

  it("getAlertsByProfile/getCountByProfile: erro propaga, não vira []/0", async () => {
    db.result = { data: null, error: dbError, count: null };
    await expect(communityAlertService.getAlertsByProfile("p-1")).rejects.toEqual(dbError);
    await expect(communityAlertService.getCountByProfile("p-1")).rejects.toEqual(dbError);
  });
});
