import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  in: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({ in: mocks.in }),
    }),
  },
}));

import { resolveBusinessProfileIdsByDataIds } from "./businessFavoriteAdapters";

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("resolveBusinessProfileIdsByDataIds: lotes de 100 no .in()", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.in.mockImplementation(async (_column: string, ids: string[]) => ({
      data: ids.map((id) => ({
        id,
        profile_id: uuid(900_000 + Number(id.slice(-6))),
      })),
      error: null,
    }));
  });

  it("237 ids viram lotes 100/100/37, ordem preservada, duplicados fora", async () => {
    const ids = Array.from({ length: 237 }, (_, index) => uuid(index + 1));

    const result = await resolveBusinessProfileIdsByDataIds([
      ...ids,
      ids[0],
      "nao-e-uuid",
    ]);

    expect(mocks.in).toHaveBeenCalledTimes(3);
    expect(
      mocks.in.mock.calls.map((call) => (call[1] as string[]).length),
    ).toEqual([100, 100, 37]);
    expect(result).toHaveLength(237);
    expect(result[0]).toBe(uuid(900_001));
    expect(result[236]).toBe(uuid(900_237));
  });

  it("erro no 2o lote propaga, sem projecao parcial", async () => {
    const failure = new Error("PostgREST unavailable");
    mocks.in
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: null, error: failure });
    const ids = Array.from({ length: 150 }, (_, index) => uuid(index + 1));

    await expect(resolveBusinessProfileIdsByDataIds(ids)).rejects.toBe(failure);
    expect(mocks.in).toHaveBeenCalledTimes(2);
  });

  it("lista vazia ou so invalida nao consulta o servidor", async () => {
    await expect(resolveBusinessProfileIdsByDataIds([])).resolves.toEqual([]);
    await expect(
      resolveBusinessProfileIdsByDataIds(["nao-e-uuid"]),
    ).resolves.toEqual([]);
    expect(mocks.in).not.toHaveBeenCalled();
  });
});
