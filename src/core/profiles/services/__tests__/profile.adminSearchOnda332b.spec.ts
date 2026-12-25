import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  or: vi.fn(),
  limit: vi.fn(),
  order: vi.fn(),
  range: vi.fn(),
  trackError: vi.fn(),
  response: { data: [] as unknown, count: 0 as number | null, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: mocks.trackError,
}));

import { getAdminProfilesList, getProfilesFiltered } from "../profile.queries";

describe("Busca admin de perfis (onda 332B)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.response = { data: [], count: 0, error: null };

    const chain: Record<string, unknown> = {
      select: mocks.select,
      eq: mocks.eq,
      or: mocks.or,
      limit: mocks.limit,
      order: mocks.order,
      range: mocks.range,
      then: (resolve: (value: unknown) => void) => resolve(mocks.response),
    };
    mocks.from.mockReturnValue(chain);
    for (const method of [mocks.select, mocks.eq, mocks.or, mocks.limit, mocks.order]) {
      method.mockReturnValue(chain);
    }
    mocks.range.mockImplementation(async () => mocks.response);
  });

  it("getAdminProfilesList busca sem acento via SSOT (variante acento-insensível)", async () => {
    await getAdminProfilesList({ search: "sebastiao" });
    expect(mocks.or).toHaveBeenCalledTimes(1);
    const filter = mocks.or.mock.calls[0][0] as string;
    expect(filter).toContain("name.ilike.%sebastiao%");
    expect(filter).toContain("name.ilike.%s_b_st___%");
    expect(filter).toContain("username.ilike.%s_b_st___%");
  });

  it("getProfilesFiltered busca sem acento via SSOT nas mesmas colunas", async () => {
    await getProfilesFiltered({ search: "sebastiao" });
    expect(mocks.or).toHaveBeenCalledTimes(1);
    const filter = mocks.or.mock.calls[0][0] as string;
    expect(filter).toContain("name.ilike.%s_b_st___%");
    expect(filter).toContain("display_name.ilike.%s_b_st___%");
    expect(filter).toContain("username.ilike.%s_b_st___%");
    expect(filter).toContain("user_id.ilike.%sebastiao%");
  });

  it("termo impesquisável falha fechado sem consultar (nunca lista todos)", async () => {
    await expect(getAdminProfilesList({ search: "%%%" })).resolves.toEqual([]);
    await expect(getProfilesFiltered({ search: "%%%" })).resolves.toEqual({
      data: [],
      total: 0,
    });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("sem termo ou só espaços segue listagem sem filtro de texto", async () => {
    await getAdminProfilesList({ search: "   " });
    await getProfilesFiltered({});
    expect(mocks.from).toHaveBeenCalledTimes(2);
    expect(mocks.or).not.toHaveBeenCalled();
  });

  it("erro da query propaga (erro ≠ vazio)", async () => {
    mocks.response = { data: null, count: null, error: new Error("boom") };
    await expect(getProfilesFiltered({ search: "sebastiao" })).rejects.toThrow("boom");
  });
});
