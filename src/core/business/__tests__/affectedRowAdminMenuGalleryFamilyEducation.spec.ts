import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: [] as unknown, error: null as unknown },
  single: { data: { id: "row-1", is_featured: false } as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "update", "delete", "eq", "neq", "in", "or", "order", "limit", "insert", "upsert"])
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
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: {
    getCurrentUser: vi.fn(async () => ({ id: "user-1", email: "a@b.com" })),
  },
}));
vi.mock("@/core/realtime", () => ({ realtimeService: { subscribe: vi.fn() } }));
vi.mock("@/core/community-events", () => ({ eventMutationService: {} }));
vi.mock("@/core/media/services/MediaService", () => ({ mediaService: {} }));
vi.mock("@/core/billing/BusinessSubscriptionService", () => ({ BusinessSubscriptionService: {} }));
vi.mock("@/core/billing/entitlements", () => ({ EntitlementsService: {} }));
vi.mock("@/core/billing/services/CatalogService", () => ({ CatalogService: {} }));
vi.mock("@/core/media", () => ({
  isMediaAssetReference: vi.fn(() => false),
  resolveMediaAssetSource: vi.fn(async () => null),
}));

import { adminCouponsService } from "@/core/admin/services/AdminCouponsService";
import { adminEventsService } from "@/core/admin/services/AdminEventsService";
import { businessGalleryService } from "@/core/business/services/BusinessGalleryService";
import { MenuService } from "@/core/business/services/MenuService";
import {
  deleteEducationEvent,
  deleteEducationProfile,
  deleteEducationProgram,
} from "@/core/education/services/education.mutations";
import { FamilyService } from "@/core/family/services/FamilyService";

describe("admin/menu/galeria/familia/educacao confirma linha afetada", () => {
  beforeEach(() => {
    state.result = { data: [], error: null };
    state.single = { data: { id: "row-1", is_featured: false }, error: null };
  });
  const ok = () => {
    state.result = { data: [{ id: "row-1" }], error: null };
  };

  it("admin cupom: excluir/alternar sem linha nao finge sucesso", async () => {
    await expect(adminCouponsService.deleteCoupon("c1")).rejects.toThrow(/sem permissao/);
    await expect(adminCouponsService.toggleActive("c1", true)).rejects.toThrow(/sem permissao/);
    ok();
    await expect(adminCouponsService.deleteCoupon("c1")).resolves.toBe(true);
  });

  it("admin evento: excluir/cancelar/concluir sem linha nao finge sucesso", async () => {
    await expect(adminEventsService.deleteEvent("e1")).rejects.toThrow(/sem permissao/);
    await expect(adminEventsService.cancelEvent("e1")).rejects.toThrow(/sem permissao/);
    await expect(adminEventsService.markAsCompleted("e1")).rejects.toThrow(/sem permissao/);
    // Onda 319A: ack exato — id comandado + status comandado.
    state.result = { data: [{ id: "e1", status: "cancelled" }], error: null };
    await expect(adminEventsService.cancelEvent("e1")).resolves.toBe(true);
  });

  it("menu: excluir item/variacao/adicional sem linha devolve erro", async () => {
    expect((await MenuService.deleteItem("i1")).error).toMatch(/sem permissao/);
    expect((await MenuService.deleteVariation("v1")).error).toMatch(/sem permissao/);
    expect((await MenuService.deleteAddon("a1")).error).toMatch(/sem permissao/);
    ok();
    expect((await MenuService.deleteItem("i1")).data).toBe(true);
  });

  it("galeria: remover/destacar/reordenar sem linha nao finge sucesso", async () => {
    await expect(businessGalleryService.remove("b1", "p1")).rejects.toThrow(/sem permissao/);
    await expect(businessGalleryService.setFeatured("b1", "p1")).rejects.toThrow(/sem permissao/);
    // Onda 18: reordenar exige permutacao exata; galeria vazia x ["p1"] e
    // conflito (recarregar), nao mais sucesso parcial nem erro de permissao.
    await expect(businessGalleryService.reorder("b1", ["p1"])).rejects.toThrow(/recarregue/);
    ok();
    await expect(businessGalleryService.setFeatured("b1", "p1")).resolves.toBeUndefined();
  });

  it("familia: aceitar/recusar/remover/area/alerta sem linha nao finge sucesso", async () => {
    await expect(FamilyService.acceptFamilyInvite("f1")).rejects.toThrow(/sem permissao/);
    await expect(FamilyService.rejectFamilyInvite("f1")).rejects.toThrow(/sem permissao/);
    await expect(FamilyService.removeFamilyConnection("f1")).rejects.toThrow(/sem permissao/);
    await expect(FamilyService.updateGeofence("g1", {})).rejects.toThrow(/sem permissao/);
    await expect(FamilyService.deleteGeofence("g1")).rejects.toThrow(/sem permissao/);
    await expect(FamilyService.markAlertAsRead("al1")).rejects.toThrow(/sem permissao/);
    // Em massa: 0 linhas = nada nao lido, sucesso legitimo.
    await expect(FamilyService.markAllAlertsAsRead()).resolves.toBeUndefined();
    ok();
    await expect(FamilyService.removeFamilyConnection("f1")).resolves.toBeUndefined();
  });

  it("educacao: excluir perfil/programa/evento sem linha devolve erro", async () => {
    expect((await deleteEducationProfile("p1")).error?.message).toMatch(/sem permissao/);
    expect((await deleteEducationProgram("p1")).error?.message).toMatch(/sem permissao/);
    expect((await deleteEducationEvent("e1")).error?.message).toMatch(/sem permissao/);
    ok();
    expect((await deleteEducationProgram("p1")).error).toBeNull();
  });
});
