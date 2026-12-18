import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  or: vi.fn(),
  ilike: vi.fn(),
  order: vi.fn(),
  range: vi.fn(),
  response: { data: [] as unknown, count: 0 as number | null, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getAccessibleProfilesByIds: vi.fn(async () => []) },
}));

import { adminClassifiedsService } from "../AdminClassifiedsService";

describe("Busca admin de classificados (onda 347B)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.response = { data: [], count: 0, error: null };

    const chain: Record<string, unknown> = {
      select: mocks.select,
      eq: mocks.eq,
      or: mocks.or,
      ilike: mocks.ilike,
      order: mocks.order,
      range: mocks.range,
    };
    mocks.from.mockReturnValue(chain);
    for (const method of [mocks.select, mocks.eq, mocks.or, mocks.ilike, mocks.order]) {
      method.mockReturnValue(chain);
    }
    mocks.range.mockImplementation(async () => mocks.response);
  });

  it("busca título e descrição via SSOT, com variante acento-insensível", async () => {
    await adminClassifiedsService.getAllClassifieds({ search: "sofa" });

    expect(mocks.ilike).not.toHaveBeenCalled();
    expect(mocks.or).toHaveBeenCalledTimes(1);
    const filter = mocks.or.mock.calls[0][0] as string;
    expect(filter).toContain("title.ilike.%sofa%");
    expect(filter).toContain("title.ilike.%s_f_%");
    expect(filter).toContain("description.ilike.%sofa%");
    expect(filter).toContain("description.ilike.%s_f_%");
  });

  it("termo impesquisável falha fechado sem consultar (nunca lista todos)", async () => {
    await expect(
      adminClassifiedsService.getAllClassifieds({ search: "%%%" }),
    ).resolves.toEqual({ data: [], total: 0, page: 1, totalPages: 0 });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("sem termo ou só espaços segue listagem sem filtro de texto", async () => {
    await adminClassifiedsService.getAllClassifieds({ search: "   " });
    await adminClassifiedsService.getAllClassifieds({});

    expect(mocks.from).toHaveBeenCalledTimes(2);
    expect(mocks.or).not.toHaveBeenCalled();
    expect(mocks.ilike).not.toHaveBeenCalled();
  });

  it("filtros de status/categoria seguem aplicados junto da busca", async () => {
    await adminClassifiedsService.getAllClassifieds({
      search: "sofa",
      status: "active",
      categoryId: "cat-1",
    });

    expect(mocks.eq).toHaveBeenCalledWith("status", "active");
    expect(mocks.eq).toHaveBeenCalledWith("category_id", "cat-1");
    expect(mocks.or).toHaveBeenCalledTimes(1);
  });

  it("erro da query propaga (erro ≠ vazio)", async () => {
    mocks.response = { data: null, count: null, error: new Error("boom") };

    await expect(
      adminClassifiedsService.getAllClassifieds({ search: "sofa" }),
    ).rejects.toThrow("boom");
  });
});
