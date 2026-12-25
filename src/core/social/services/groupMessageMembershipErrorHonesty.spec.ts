import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 291B — resíduos 290B: getGroupMessageById/isMemberOfGroup
// engoliam erro como null/false (falha == inexistente/nao-membro).
// Contrato: null/false so com resposta valida sem linha (maybeSingle);
// erro de consulta/perfil propaga; o consumidor realtime reconcilia
// via invalidateQueries (refetch = retry), sem rejeicao nao tratada.

type Result = { data: unknown; error: { code?: string; message: string } | null };
const results = new Map<string, Result>();
const profile = vi.hoisted(() => ({
  getRequiredActiveProfile: vi.fn(async () => ({ id: "p1" })),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.maybeSingle = () =>
        Promise.resolve(results.get(table) ?? { data: null, error: null });
      // single() nao pode voltar: 0 linhas viraria PGRST116 ambiguo.
      builder.single = () => {
        throw new Error("single() proibido nestas leituras");
      };
      return builder;
    },
    rpc: () => Promise.resolve({ data: null, error: null }),
  },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: profile,
}));

import { GroupService } from "./GroupService";
import { SocialGroupInteractionsService } from "./SocialGroupInteractionsService";

const boom = { code: "57014", message: "statement timeout" };

beforeEach(() => {
  results.clear();
  profile.getRequiredActiveProfile.mockReset();
  profile.getRequiredActiveProfile.mockResolvedValue({ id: "p1" });
});

describe("isMemberOfGroup (291B)", () => {
  it("membro -> true; sem linha -> false (resposta valida)", async () => {
    results.set("group_members_new", { data: { id: "gm1" }, error: null });
    await expect(
      SocialGroupInteractionsService.isMemberOfGroup("g1"),
    ).resolves.toBe(true);
    results.set("group_members_new", { data: null, error: null });
    await expect(
      SocialGroupInteractionsService.isMemberOfGroup("g1"),
    ).resolves.toBe(false);
  });

  it("erro de consulta propaga, nao vira false", async () => {
    results.set("group_members_new", { data: null, error: boom });
    await expect(
      SocialGroupInteractionsService.isMemberOfGroup("g1"),
    ).rejects.toMatchObject({ message: "statement timeout" });
  });

  it("falha ao resolver perfil propaga, nao vira false", async () => {
    profile.getRequiredActiveProfile.mockRejectedValue(
      new Error("sem perfil ativo"),
    );
    await expect(
      SocialGroupInteractionsService.isMemberOfGroup("g1"),
    ).rejects.toThrow("sem perfil ativo");
  });
});

describe("getGroupMessageById (291B)", () => {
  it("encontrada -> mensagem com profile achatado; sem linha -> null", async () => {
    results.set("group_messages_new", {
      data: { id: "m1", content: "Oi", profile: [{ id: "p1", name: "Ana" }] },
      error: null,
    });
    await expect(
      SocialGroupInteractionsService.getGroupMessageById("m1"),
    ).resolves.toMatchObject({ id: "m1", profile: { id: "p1", name: "Ana" } });
    results.set("group_messages_new", { data: null, error: null });
    await expect(
      SocialGroupInteractionsService.getGroupMessageById("m1"),
    ).resolves.toBeNull();
  });

  it("erro propaga no servico canonico e no GroupService (sem null falso)", async () => {
    results.set("group_messages_new", { data: null, error: boom });
    await expect(
      SocialGroupInteractionsService.getGroupMessageById("m1"),
    ).rejects.toMatchObject({ message: "statement timeout" });
    await expect(GroupService.getGroupMessageById("m1")).rejects.toMatchObject(
      { message: "statement timeout" },
    );
  });
});

describe("consumidor realtime (291B)", () => {
  it("erro/ausencia no enriquecimento reconcilia via invalidateQueries", () => {
    const hook = readFileSync(
      join(process.cwd(), "src/core/community-groups/hooks/useGroupQueries.ts"),
      "utf8",
    );
    const slice = hook.slice(hook.indexOf("GroupService.getGroupMessageById(row.id)"));
    expect(slice.slice(0, 700)).toContain("catch {");
    expect(slice.slice(0, 700)).toContain(
      "queryClient.invalidateQueries({ queryKey })",
    );
    expect(hook).not.toContain("if (!fullMessage) return;");
  });
});
