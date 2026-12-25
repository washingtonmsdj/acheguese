import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: null as unknown, error: null as unknown },
  profileError: null as unknown,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order"])
        b[m] = vi.fn(() => b);
      b.maybeSingle = vi.fn(async () => state.result);
      b.then = (r: (v: typeof state.result) => unknown) =>
        Promise.resolve(state.result).then(r);
      return b;
    }),
  },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getRequiredActiveProfile: vi.fn(async () => {
      if (state.profileError) throw state.profileError;
      return { id: "profile-1" };
    }),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { ProfileSavedEntityService } from "./ProfileSavedEntityService";

describe("ProfileSavedEntityService: erro de leitura nao e vazio/falso", () => {
  beforeEach(() => {
    state.result = { data: [], error: null };
    state.profileError = null;
  });

  it("getSavedEntityIds rejeita quando a consulta falha (nao retorna [])", async () => {
    state.result = { data: null, error: new Error("PostgREST unavailable") };
    await expect(
      ProfileSavedEntityService.getSavedEntityIds("classified"),
    ).rejects.toThrow(/Nao foi possivel carregar os itens salvos/);
  });

  it("getSavedEntityIds rejeita quando o perfil ativo falha", async () => {
    state.profileError = new Error("sem perfil ativo");
    await expect(
      ProfileSavedEntityService.getSavedEntityIds("event"),
    ).rejects.toThrow(/Nao foi possivel carregar os itens salvos/);
  });

  it("getSavedEntityIds retorna [] somente quando nao ha salvos de verdade", async () => {
    await expect(
      ProfileSavedEntityService.getSavedEntityIds("vaga"),
    ).resolves.toEqual([]);
  });

  it("getSavedEntityIds retorna os ids salvos", async () => {
    state.result = {
      data: [{ tourist_point_id: "tp-1" }, { tourist_point_id: "tp-2" }],
      error: null,
    };
    await expect(
      ProfileSavedEntityService.getSavedEntityIds("tourist_point"),
    ).resolves.toEqual(["tp-1", "tp-2"]);
  });

  it("isSaved rejeita quando a consulta falha (nao retorna false)", async () => {
    state.result = { data: null, error: new Error("PostgREST unavailable") };
    await expect(
      ProfileSavedEntityService.isSaved("classified", "item-1"),
    ).rejects.toThrow(/Nao foi possivel verificar se o item esta salvo/);
  });

  it("isSaved retorna false somente quando o item nao esta salvo de verdade", async () => {
    state.result = { data: null, error: null };
    await expect(
      ProfileSavedEntityService.isSaved("event", "item-1"),
    ).resolves.toBe(false);
  });

  it("isSaved retorna true quando o item esta salvo", async () => {
    state.result = { data: { vaga_id: "item-1" }, error: null };
    await expect(
      ProfileSavedEntityService.isSaved("vaga", "item-1"),
    ).resolves.toBe(true);
  });
});
