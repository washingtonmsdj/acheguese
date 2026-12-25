import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resolveBusinessDataIdFromProfile: vi.fn(),
  resolveBusinessProfileIdsByDataIds: vi.fn(),
  list: vi.fn(),
  logError: vi.fn(),
  trackError: vi.fn(),
}));

vi.mock("./BusinessFavoriteStore", () => ({
  BusinessFavoriteStore: { list: mocks.list },
}));

vi.mock("./businessFavoriteAdapters", () => ({
  resolveBusinessDataIdFromProfile: mocks.resolveBusinessDataIdFromProfile,
  resolveBusinessProfileIdsByDataIds: mocks.resolveBusinessProfileIdsByDataIds,
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: mocks.logError },
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: mocks.trackError,
}));

import { getCurrentUserBusinessFavorites } from "./favorites.queries";

const page = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => ({
    business_id: `business-${from + index}`,
  }));

describe("getCurrentUserBusinessFavorites: paginacao completa", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.resolveBusinessProfileIdsByDataIds.mockImplementation(
      async (ids: string[]) => ids.map((id) => `profile:${id}`),
    );
  });

  it("pagina 100+100+37 sem truncar, preservando a ordem", async () => {
    mocks.list
      .mockResolvedValueOnce(page(0, 100))
      .mockResolvedValueOnce(page(100, 100))
      .mockResolvedValueOnce(page(200, 37));

    const result = await getCurrentUserBusinessFavorites();

    expect(mocks.list).toHaveBeenCalledTimes(3);
    expect(mocks.list).toHaveBeenNthCalledWith(1, { limit: 100, offset: 0 });
    expect(mocks.list).toHaveBeenNthCalledWith(2, { limit: 100, offset: 100 });
    expect(mocks.list).toHaveBeenNthCalledWith(3, { limit: 100, offset: 200 });
    expect(result).toHaveLength(237);
    expect(result[0]).toBe("profile:business-0");
    expect(result[236]).toBe("profile:business-236");
  });

  it("para na primeira pagina curta e deduplica entre paginas", async () => {
    mocks.list
      .mockResolvedValueOnce(page(0, 100))
      .mockResolvedValueOnce([
        { business_id: "business-99" },
        { business_id: "business-100" },
      ]);

    const result = await getCurrentUserBusinessFavorites();

    expect(mocks.list).toHaveBeenCalledTimes(2);
    expect(result).toHaveLength(101);
    expect(result[99]).toBe("profile:business-99");
    expect(result[100]).toBe("profile:business-100");
  });

  it("falha na 2a pagina rejeita e nunca devolve parcial como sucesso", async () => {
    const failure = new Error("PostgREST unavailable");
    mocks.list
      .mockResolvedValueOnce(page(0, 100))
      .mockRejectedValueOnce(failure);

    await expect(getCurrentUserBusinessFavorites()).rejects.toBe(failure);
    expect(mocks.resolveBusinessProfileIdsByDataIds).not.toHaveBeenCalled();
    expect(mocks.trackError).toHaveBeenCalledTimes(1);
  });

  it("janela maxima do servidor cheia rejeita em vez de truncar", async () => {
    // offset 0..10000 em passos de 100 = 101 paginas cheias (10100 itens):
    // pode haver mais alem do offset maximo, entao nao e sucesso parcial.
    mocks.list.mockImplementation(async ({ offset }: { offset: number }) =>
      page(offset, 100),
    );

    await expect(getCurrentUserBusinessFavorites()).rejects.toThrow(
      "janela paginavel",
    );
    expect(mocks.list).toHaveBeenCalledTimes(101);
    expect(mocks.list).toHaveBeenLastCalledWith({ limit: 100, offset: 10_000 });
    expect(mocks.resolveBusinessProfileIdsByDataIds).not.toHaveBeenCalled();
  });
});
