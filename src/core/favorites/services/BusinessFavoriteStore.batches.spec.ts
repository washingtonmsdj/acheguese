import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: mocks.rpc },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { BusinessFavoriteStore } from "./BusinessFavoriteStore";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("BusinessFavoriteStore.getFavoritedBusinessIds: lotes de 100", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("mais de 100 UUIDs: chama o RPC em lotes <=100 e une os resultados", async () => {
    const ids = Array.from({ length: 250 }, (_, i) => uuid(i + 1));
    // Favoritos espalhados pelos 3 lotes (incl. alem do 100o candidato).
    const favorited = [uuid(1), uuid(100), uuid(101), uuid(250)];
    mocks.rpc.mockImplementation(
      async (_fn: string, args: { p_business_ids: string[] }) => ({
        data: args.p_business_ids.filter((id) => favorited.includes(id)),
        error: null,
      }),
    );

    const result = await BusinessFavoriteStore.getFavoritedBusinessIds(ids);

    expect(mocks.rpc).toHaveBeenCalledTimes(3);
    const batchSizes = mocks.rpc.mock.calls.map(
      (call) => (call[1] as { p_business_ids: string[] }).p_business_ids.length,
    );
    expect(batchSizes).toEqual([100, 100, 50]);
    expect(Math.max(...batchSizes)).toBeLessThanOrEqual(100);
    // Uniao completa: nenhum favorito alem do primeiro lote se perde.
    expect([...result].sort()).toEqual([...favorited].sort());
  });

  it("exatamente 100 UUIDs: uma unica chamada", async () => {
    const ids = Array.from({ length: 100 }, (_, i) => uuid(i + 1));
    mocks.rpc.mockResolvedValue({ data: [uuid(100)], error: null });

    await expect(
      BusinessFavoriteStore.getFavoritedBusinessIds(ids),
    ).resolves.toEqual([uuid(100)]);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("falha em lote posterior propaga (nao devolve uniao parcial)", async () => {
    const ids = Array.from({ length: 150 }, (_, i) => uuid(i + 1));
    const failure = new Error("RPC unavailable");
    mocks.rpc
      .mockResolvedValueOnce({ data: [uuid(1)], error: null })
      .mockResolvedValueOnce({ data: null, error: failure });

    await expect(
      BusinessFavoriteStore.getFavoritedBusinessIds(ids),
    ).rejects.toBe(failure);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });

  it("sem candidatos validos nao chama o RPC", async () => {
    await expect(
      BusinessFavoriteStore.getFavoritedBusinessIds(["nao-e-uuid"]),
    ).resolves.toEqual([]);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
