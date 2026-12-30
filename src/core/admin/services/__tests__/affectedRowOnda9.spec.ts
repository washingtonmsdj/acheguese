import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: [] as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "update", "delete", "eq", "neq", "in", "or", "order", "limit", "insert", "upsert", "ilike", "range", "not", "gte", "lte"])
        b[m] = vi.fn(() => b);
      b.single = vi.fn(async () => ({ data: { id: "row-1" }, error: null }));
      b.maybeSingle = vi.fn(async () => ({ data: { id: "row-1" }, error: null }));
      b.then = (r: (v: typeof state.result) => unknown) =>
        Promise.resolve(state.result).then(r);
      return b;
    }),
    rpc: vi.fn(async () => state.result),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { adminCommunityAlertsService } from "../AdminCommunityAlertsService";
import { adminCommunityInterestService } from "../AdminCommunityInterestService";
import { adminPickupPointsService } from "../AdminPickupPointsService";
import { adminPromotionsService } from "../AdminPromotionsService";

describe("mutacoes onda 9 confirma linha afetada", () => {
  beforeEach(() => {
    state.result = { data: [], error: null };
  });
  const ok = () => {
    state.result = { data: [{ id: "row-1" }], error: null };
  };

  it("promocoes: atualizar/alternar/excluir sem linha devolve false", async () => {
    await expect(adminPromotionsService.updatePromotion("p1", { title: "X" } as never)).resolves.toBe(false);
    await expect(adminPromotionsService.toggleActive("p1", true)).resolves.toBe(false);
    await expect(adminPromotionsService.deletePromotion("p1")).resolves.toBe(false);
    ok();
    await expect(adminPromotionsService.toggleActive("p1", true)).resolves.toBe(true);
    await expect(adminPromotionsService.deletePromotion("p1")).resolves.toBe(true);
  });

  it("pickup/localizacao: atualizar/excluir sem linha lanca erro", async () => {
    await expect(adminPickupPointsService.updatePickupPoint("k1", { name: "Ponto" })).rejects.toThrow(/sem permissao/);
    await expect(adminPickupPointsService.deletePickupPoint("k1")).rejects.toThrow(/sem permissao/);
    // 304B: sucesso exige a linha do proprio id, nao qualquer linha.
    state.result = { data: [{ id: "k1" }], error: null };
    await expect(adminPickupPointsService.updatePickupPoint("k1", { name: "Ponto" })).resolves.toBeUndefined();
    await expect(adminPickupPointsService.deletePickupPoint("k1")).resolves.toBeUndefined();
  });

  it("alertas: termo bloqueado remover/alternar sem linha devolve false", async () => {
    await expect(adminCommunityAlertsService.removeBlockedTerm("t1")).resolves.toBe(false);
    await expect(adminCommunityAlertsService.toggleBlockedTerm("t1", true)).resolves.toBe(false);
    // Ack exato (onda 321A): id e estado comandados, não qualquer linha.
    state.result = { data: [{ id: "t1", is_active: true }], error: null };
    await expect(adminCommunityAlertsService.removeBlockedTerm("t1")).resolves.toBe(true);
    await expect(adminCommunityAlertsService.toggleBlockedTerm("t1", true)).resolves.toBe(true);
  });

  it("interesse/localizacao: atualizar registro sem linha devolve ok false", async () => {
    await expect(
      adminCommunityInterestService.updateRegistration("r1", { admin_notes: "ok" }),
    ).resolves.toEqual({ ok: false, error: "Registro nao encontrado ou sem permissao" });
    state.result = {
      data: [{ id: "r1", admin_status: "reviewed", admin_notes: "ok" }],
      error: null,
    };
    await expect(
      adminCommunityInterestService.updateRegistration("r1", { admin_notes: "ok" }),
    ).resolves.toEqual({ ok: true });
  });
});
