import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: null as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "update", "delete", "eq", "in", "or", "order", "limit", "insert", "upsert"])
        b[m] = vi.fn(() => b);
      b.single = vi.fn(async () => state.result);
      b.maybeSingle = vi.fn(async () => state.result);
      b.then = (r: (v: typeof state.result) => unknown) =>
        Promise.resolve(state.result).then(r);
      return b;
    }),
    rpc: vi.fn(async () => state.result),
  },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getRequiredActiveProfile: vi.fn(async () => ({ id: "profile-1" })) },
}));
vi.mock("@/core/session/services/SessionService", () => ({ SessionService: {} }));
vi.mock("@/core/profiles/services/ProfileRpcService", () => ({ ProfileRpcService: {} }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { AddressRepositorySupabase } from "@/core/address/repositories/AddressRepositorySupabase";
import { ProfileSavedEntityService } from "@/core/engagement/services/ProfileSavedEntityService";
import { ProfileLinksService } from "@/core/profiles/services/multi-profile/profileLinksService";
import { ProfileMembersService } from "@/core/profiles/services/multi-profile/profileMembersService";

describe("perfil/endereco/salvos confirma linha afetada", () => {
  beforeEach(() => {
    state.result = { data: [], error: null };
  });

  it("endereco: apagar sem linha afetada nao finge sucesso", async () => {
    await expect(new AddressRepositorySupabase().delete("addr-1")).rejects.toThrow(
      /not found or no permission/,
    );
  });
  it("endereco: apagar com linha afetada confirma", async () => {
    state.result = { data: [{ id: "addr-1" }], error: null };
    await expect(new AddressRepositorySupabase().delete("addr-1")).resolves.toBeUndefined();
  });

  it("link: excluir sem linha afetada nao finge sucesso", async () => {
    const r = await ProfileLinksService.deleteLink("link-1");
    expect(r.success).toBe(false);
  });
  it("link: excluir com linha afetada confirma", async () => {
    state.result = { data: [{ id: "link-1" }], error: null };
    const r = await ProfileLinksService.deleteLink("link-1");
    expect(r.success).toBe(true);
  });
  it("link: reordenar com algum sem linha afetada nao finge sucesso", async () => {
    const r = await ProfileLinksService.reorderLinks([{ id: "link-1", display_order: 1 }]);
    expect(r.success).toBe(false);
  });
  it("link: reordenar com linha afetada confirma", async () => {
    state.result = { data: [{ id: "link-1" }], error: null };
    const r = await ProfileLinksService.reorderLinks([{ id: "link-1", display_order: 1 }]);
    expect(r.success).toBe(true);
  });

  it("membro: remover sem linha afetada nao finge sucesso", async () => {
    const r = await ProfileMembersService.removeMember("profile-1", "user-1");
    expect(r.success).toBe(false);
  });
  it("membro: remover com linha afetada confirma", async () => {
    state.result = { data: [{ profile_id: "profile-1" }], error: null };
    const r = await ProfileMembersService.removeMember("profile-1", "user-1");
    expect(r.success).toBe(true);
  });

  it("salvo: remover sem linha afetada nao finge sucesso", async () => {
    await expect(ProfileSavedEntityService.remove("classified", "item-1")).rejects.toThrow(
      /nao encontrado ou sem permissao/,
    );
  });
  it("salvo: remover com linha afetada confirma", async () => {
    state.result = { data: [{ classified_id: "item-1" }], error: null };
    await expect(
      ProfileSavedEntityService.remove("classified", "item-1"),
    ).resolves.toBeUndefined();
  });
  it("salvo: limpar tudo com 0 linhas continua sucesso (ja estava vazio)", async () => {
    await expect(
      ProfileSavedEntityService.clearProfileSavedEntities("classified"),
    ).resolves.toBeUndefined();
  });
});
