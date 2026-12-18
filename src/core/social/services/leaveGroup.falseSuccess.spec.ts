import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 309B — sair do grupo não pode dar sucesso falso.
// leaveGroup fazia delete sem .select(): se a RLS filtrasse a linha (ou a
// pessoa já não fosse membro), o banco devolvia error=null com 0 linhas
// afetadas e o serviço retornava success=true — a UI dizia "Você saiu do
// grupo" com a pessoa ainda dentro. Mesmo padrão já corrigido em
// updateGroupMemberRole/deleteGroupMessage neste arquivo: confirmar a
// linha afetada.

const state: { result: { data: unknown; error: unknown } } = {
  result: { data: [{ id: "m1" }], error: null },
};

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {};
      builder.delete = () => builder;
      builder.eq = () => builder;
      builder.select = () => builder;
      builder.then = (
        onFulfilled: (value: typeof state.result) => unknown,
      ) => Promise.resolve(state.result).then(onFulfilled);
      return builder;
    },
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getRequiredActiveProfile: vi.fn(async () => ({ id: "p1" })),
  },
}));

import { SocialGroupInteractionsService } from "./SocialGroupInteractionsService";

describe("leaveGroup — sucesso nunca falso", () => {
  beforeEach(() => {
    state.result = { data: [{ id: "m1" }], error: null };
  });

  it("0 linhas afetadas (RLS/sem vínculo) é falha, não saída confirmada", async () => {
    state.result = { data: [], error: null };
    const result = await SocialGroupInteractionsService.leaveGroup("g1");
    expect(result.success).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it("linha removida confirma a saída", async () => {
    const result = await SocialGroupInteractionsService.leaveGroup("g1");
    expect(result.success).toBe(true);
  });

  it("erro do banco continua falha com a mensagem", async () => {
    state.result = {
      data: null,
      error: { code: "42501", message: "permission denied" },
    };
    const result = await SocialGroupInteractionsService.leaveGroup("g1");
    expect(result.success).toBe(false);
    expect(result.error).toContain("permission denied");
  });
});
