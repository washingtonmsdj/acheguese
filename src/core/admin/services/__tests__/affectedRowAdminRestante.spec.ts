import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: [] as unknown, error: null as unknown },
  single: { data: { id: "row-1" } as unknown, error: null as unknown },
  distributed: [] as string[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "update", "delete", "eq", "neq", "in", "or", "order", "limit", "insert", "upsert", "ilike", "range", "not", "gte", "lte"])
        b[m] = vi.fn(() => b);
      b.single = vi.fn(async () => state.single);
      b.maybeSingle = vi.fn(async () => state.single);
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
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getAccessibleProfilesByIds: vi.fn(async () => []) },
}));
vi.mock("@/core/work-opportunities/services/VagaPublicationDistributionService", () => ({
  VagaPublicationDistributionService: {
    distributePublishedVaga: vi.fn(async (id: string) => {
      state.distributed.push(id);
    }),
  },
}));

import { adminClassifiedsService } from "../AdminClassifiedsService";
import { AdminFraudService } from "../AdminFraudService";
import { adminGastronomyService } from "../AdminGastronomyService";
import { AdminVagasService } from "../AdminVagasService";

describe("admin restante confirma linha afetada (onda 8)", () => {
  beforeEach(() => {
    state.result = { data: [], error: null };
    state.single = { data: { id: "row-1" }, error: null };
    state.distributed = [];
  });
  const ok = () => {
    state.result = { data: [{ id: "row-1" }], error: null };
  };

  it("classificados: excluir/aprovar/rejeitar/vendido/reativar/alternar sem linha nao finge sucesso", async () => {
    state.single = { data: { id: "c1" }, error: null };
    await expect(adminClassifiedsService.deleteClassified("c1")).rejects.toThrow(/sem permissao/);
    await expect(adminClassifiedsService.approveClassified("c1")).rejects.toThrow(/sem permissao/);
    await expect(adminClassifiedsService.rejectClassified("c1")).rejects.toThrow(/sem permissao/);
    await expect(adminClassifiedsService.markAsSold("c1")).rejects.toThrow(/sem permissao/);
    await expect(adminClassifiedsService.reactivateClassified("c1")).rejects.toThrow(/sem permissao/);
    await expect(adminClassifiedsService.toggleActive("c1", true)).rejects.toThrow(/sem permissao/);
    state.result = { data: [{ id: "c1", status: "active" }], error: null };
    await expect(adminClassifiedsService.approveClassified("c1")).resolves.toBe(true);
    state.result = { data: [{ id: "c1" }], error: null };
    await expect(adminClassifiedsService.deleteClassified("c1")).resolves.toBe(true);
  });

  it("gastronomia admin: perfil/cardapio/item sem linha devolve false", async () => {
    await expect(adminGastronomyService.toggleActive("p1", true)).resolves.toBe(false);
    await expect(adminGastronomyService.deleteProfile("p1")).resolves.toBe(false);
    await expect(adminGastronomyService.toggleMenuItem("i1", true)).resolves.toBe(false);
    await expect(adminGastronomyService.toggleMenu("m1", true)).resolves.toBe(false);
    ok();
    await expect(adminGastronomyService.toggleActive("p1", true)).resolves.toBe(true);
    await expect(adminGastronomyService.deleteProfile("p1")).resolves.toBe(true);
  });

  it("vagas: status/renovar/destaque/urgencia sem linha devolve false e nao distribui", async () => {
    await expect(AdminVagasService.publicarVaga("v1")).resolves.toBe(false);
    await expect(AdminVagasService.renovarVaga("v1")).resolves.toBe(false);
    await expect(AdminVagasService.toggleDestaque("v1", true)).resolves.toBe(false);
    await expect(AdminVagasService.toggleUrgencia("v1", true)).resolves.toBe(false);
    expect(state.distributed).toEqual([]);
    ok();
    await expect(AdminVagasService.publicarVaga("v1")).resolves.toBe(true);
    expect(state.distributed).toEqual(["v1"]);
  });

  it("fraude: revisar alerta sem linha nao finge revisao", async () => {
    await expect(
      AdminFraudService.updateAlertStatus("a1", "confirmed", "ok"),
    ).rejects.toThrow(/sem permissao/);
    state.result = { data: [{ id: "a1", status: "confirmed" }], error: null };
    await expect(
      AdminFraudService.updateAlertStatus("a1", "confirmed", "ok"),
    ).resolves.toBeUndefined();
  });
});
