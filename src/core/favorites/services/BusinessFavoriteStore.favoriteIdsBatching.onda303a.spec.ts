import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  logError: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: mocks.rpc },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: mocks.logError },
}));

import { BusinessFavoriteStore } from "./BusinessFavoriteStore";

const uuid = (index: number): string =>
  `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;

const candidates = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => uuid(index + 1));

describe("BusinessFavoriteStore.getFavoritedBusinessIds: loteamento", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("250 candidatos viram 3 lotes (100/100/50) e a uniao volta inteira", async () => {
    const ids = candidates(250);
    mocks.rpc.mockImplementation(
      async (_name: string, args: { p_business_ids: string[] }) => ({
        data: [...args.p_business_ids],
        error: null,
      }),
    );

    // Duplicado e invalido nao inflam os lotes.
    const result = await BusinessFavoriteStore.getFavoritedBusinessIds([
      ...ids,
      ids[0],
      "nao-e-uuid",
    ]);

    expect(mocks.rpc).toHaveBeenCalledTimes(3);
    expect(
      mocks.rpc.mock.calls.map(
        (call) =>
          (call[1] as { p_business_ids: string[] }).p_business_ids.length,
      ),
    ).toEqual([100, 100, 50]);
    for (const call of mocks.rpc.mock.calls) {
      expect(call[0]).toBe("get_current_user_business_favorite_ids");
    }
    expect(result).toEqual([...ids].sort());
  });

  it("erro em um lote rejeita a leitura inteira, sem resultado parcial", async () => {
    const failure = new Error("rpc unavailable");
    mocks.rpc
      .mockResolvedValueOnce({ data: [uuid(1)], error: null })
      .mockResolvedValueOnce({ data: null, error: failure });

    await expect(
      BusinessFavoriteStore.getFavoritedBusinessIds(candidates(250)),
    ).rejects.toBe(failure);
  });

  it("data null em um lote rejeita: null nao e nenhum favorito", async () => {
    mocks.rpc
      .mockResolvedValueOnce({ data: [uuid(1)], error: null })
      .mockResolvedValueOnce({ data: null, error: null });

    await expect(
      BusinessFavoriteStore.getFavoritedBusinessIds(candidates(150)),
    ).rejects.toThrow();
  });

  it("data vazio comprovado em todos os lotes resolve []", async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });

    await expect(
      BusinessFavoriteStore.getFavoritedBusinessIds(candidates(150)),
    ).resolves.toEqual([]);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });

  it("sem candidatos validos nao chama o RPC", async () => {
    await expect(
      BusinessFavoriteStore.getFavoritedBusinessIds(["nao-e-uuid"]),
    ).resolves.toEqual([]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
