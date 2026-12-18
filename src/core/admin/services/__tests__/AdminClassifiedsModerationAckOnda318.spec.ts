import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 318A: as mutacoes de moderacao de classificados no admin so
// exigiam array nao-vazio do .select() — ack de outro anuncio, de
// varias linhas ou com status oposto ao comandado virava sucesso
// ("aprovado/rejeitado/excluido") sem prova do alvo. Agora o ack tem
// de ser exatamente a linha comandada, com o status comandado.

const state = vi.hoisted(() => ({
  result: { data: [] as unknown, error: null as unknown },
  single: { data: { id: "c1" } as unknown, error: null as unknown },
  singleResult: { data: { id: "c1" } as unknown, error: null as unknown },
  selects: [] as string[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["update", "delete", "eq"])
        b[m] = vi.fn(() => b);
      b.select = vi.fn((columns?: string) => {
        state.selects.push(columns ?? "");
        return b;
      });
      b.single = vi.fn(async () => state.singleResult);
      b.maybeSingle = vi.fn(async () => state.single);
      b.then = (r: (v: typeof state.result) => unknown) =>
        Promise.resolve(state.result).then(r);
      return b;
    }),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getAccessibleProfilesByIds: vi.fn(async () => []) },
}));

import { adminClassifiedsService } from "../AdminClassifiedsService";

beforeEach(() => {
  state.result = { data: [], error: null };
  state.single = { data: { id: "c1" }, error: null };
  state.singleResult = { data: { id: "c1" }, error: null };
  state.selects = [];
});

describe("AdminClassifiedsService ack exato de moderacao (onda 318A)", () => {
  it("aprovar: ack de outro id, status oposto, varias linhas ou nulo nao finge sucesso", async () => {
    for (const data of [
      [{ id: "outro", status: "active" }],
      [{ id: "c1", status: "rejected" }],
      [
        { id: "c1", status: "active" },
        { id: "c2", status: "active" },
      ],
      null,
      [{ status: "active" }],
    ]) {
      state.result = { data, error: null };
      await expect(adminClassifiedsService.approveClassified("c1")).rejects.toThrow(
        /sem permissao para aprovar/,
      );
    }
    state.result = { data: [{ id: "c1", status: "active" }], error: null };
    await expect(adminClassifiedsService.approveClassified("c1")).resolves.toBe(true);
    expect(state.selects).toContain("id, status");
  });

  it("rejeitar/vendido/reativar/alternar exigem o status comandado", async () => {
    state.result = { data: [{ id: "c1", status: "active" }], error: null };
    await expect(adminClassifiedsService.rejectClassified("c1")).rejects.toThrow(
      /sem permissao para rejeitar/,
    );
    state.result = { data: [{ id: "c1", status: "rejected" }], error: null };
    await expect(adminClassifiedsService.rejectClassified("c1")).resolves.toBe(true);

    state.result = { data: [{ id: "c1", status: "active" }], error: null };
    await expect(adminClassifiedsService.markAsSold("c1")).rejects.toThrow(
      /sem permissao para marcar como vendido/,
    );
    state.result = { data: [{ id: "c1", status: "sold" }], error: null };
    await expect(adminClassifiedsService.markAsSold("c1")).resolves.toBe(true);

    state.result = { data: [{ id: "c1", status: "inactive" }], error: null };
    await expect(adminClassifiedsService.reactivateClassified("c1")).rejects.toThrow(
      /sem permissao para reativar/,
    );
    await expect(adminClassifiedsService.toggleActive("c1", true)).rejects.toThrow(
      /sem permissao para alterar/,
    );
    await expect(adminClassifiedsService.toggleActive("c1", false)).resolves.toBe(true);
  });

  it("excluir: ack de outro id nao prova a exclusao do comandado", async () => {
    state.result = { data: [{ id: "outro" }], error: null };
    await expect(adminClassifiedsService.deleteClassified("c1")).rejects.toThrow(
      /sem permissao para excluir/,
    );
    state.result = { data: [{ id: "c1" }], error: null };
    await expect(adminClassifiedsService.deleteClassified("c1")).resolves.toBe(true);
  });

  it("leitura/update de outro anuncio nao passa como o comandado", async () => {
    state.single = { data: { id: "outro" }, error: null };
    await expect(adminClassifiedsService.getClassifiedById("c1")).rejects.toThrow(
      /outro anuncio/,
    );
    state.single = { data: { id: "c1" }, error: null };
    state.singleResult = { data: { id: "outro" }, error: null };
    await expect(
      adminClassifiedsService.updateClassified("c1", { title: "X" }),
    ).rejects.toThrow(/sem permissao para atualizar/);
    state.singleResult = { data: { id: "c1", title: "X" }, error: null };
    await expect(
      adminClassifiedsService.updateClassified("c1", { title: "X" }),
    ).resolves.toMatchObject({ id: "c1" });
  });
});
