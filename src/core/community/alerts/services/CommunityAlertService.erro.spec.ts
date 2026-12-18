import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 29 (Comunidade C) — erro de leitura != "nenhum alerta".
// getAlerts/getBySpatialRadius capturavam o erro do Supabase, logavam e
// retornavam []: useAlerts/useAlertsBySpatialRadius (React Query) nunca
// entravam em isError e o feed exibia "Nenhum alerta ativo nesta região"
// durante uma queda/RLS — falsa calmaria justamente no módulo de
// segurança. Correção: propagar o erro (queryFn rejeita -> isError ->
// UI mostra erro + retry); sucesso vazio continua [].

const state = vi.hoisted(() => ({
  error: null as { message: string; code: string } | null,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "order", "eq", "in", "not", "is", "gte", "lte"]) {
        chain[m] = () => chain;
      }
      chain.limit = () =>
        Promise.resolve({ data: state.error ? null : [], error: state.error });
      return chain;
    },
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { communityAlertService } from "./CommunityAlertService";

beforeEach(() => {
  state.error = null;
});

describe("CommunityAlertService — erro de leitura propaga (erro != vazio)", () => {
  it("getAlerts rejeita quando o Supabase retorna erro", async () => {
    state.error = { message: "permission denied", code: "42501" };
    await expect(communityAlertService.getAlerts({})).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("getBySpatialRadius rejeita quando o Supabase retorna erro", async () => {
    state.error = { message: "statement timeout", code: "57014" };
    await expect(
      communityAlertService.getBySpatialRadius([-12.97, -38.5], 2000),
    ).rejects.toMatchObject({ code: "57014" });
  });

  it("sucesso vazio continua [] (controle)", async () => {
    await expect(communityAlertService.getAlerts({})).resolves.toEqual([]);
    await expect(
      communityAlertService.getBySpatialRadius([-12.97, -38.5], 2000),
    ).resolves.toEqual([]);
  });
});
