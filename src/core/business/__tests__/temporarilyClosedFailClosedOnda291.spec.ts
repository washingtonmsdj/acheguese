import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ result: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder = {
        select: () => builder,
        in: () => builder,
        eq: () => builder,
        order: () => builder,
        range: () => builder,
        then: (resolve: (value: unknown) => void) => resolve(mocks.result()),
      };
      return builder;
    },
  },
}));

import { BusinessHoursService } from "../BusinessHoursService";

describe("listTemporarilyClosedBusinessIds fail-closed (onda 291B)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("data null sem erro é desconhecido, não 'nenhuma fechada'", async () => {
    mocks.result.mockReturnValue({ data: null, error: null });

    const result = await BusinessHoursService.listTemporarilyClosedBusinessIds(["a"]);

    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
  });

  it("temporarily_closed_until inválido mantém fechada (não expira por NaN)", async () => {
    mocks.result.mockReturnValue({
      data: [
        { business_id: "a", is_temporarily_closed: true, temporarily_closed_until: "lixo" },
      ],
      error: null,
    });

    const result = await BusinessHoursService.listTemporarilyClosedBusinessIds(["a"]);

    expect(result).toEqual({ data: ["a"], error: null });
  });

  it("prazo vencido libera; prazo futuro e sem prazo mantêm fechada", async () => {
    mocks.result.mockReturnValue({
      data: [
        {
          business_id: "vencida",
          is_temporarily_closed: true,
          temporarily_closed_until: "2000-01-01T00:00:00Z",
        },
        {
          business_id: "futura",
          is_temporarily_closed: true,
          temporarily_closed_until: "2999-01-01T00:00:00Z",
        },
        { business_id: "sem-prazo", is_temporarily_closed: true, temporarily_closed_until: null },
      ],
      error: null,
    });

    const result = await BusinessHoursService.listTemporarilyClosedBusinessIds([
      "vencida",
      "futura",
      "sem-prazo",
    ]);

    expect(result.data).toEqual(["futura", "sem-prazo"]);
    expect(result.error).toBeNull();
  });

  it("linha fechada sem business_id é malformada: erro honesto, não descarte silencioso", async () => {
    mocks.result.mockReturnValue({
      data: [
        { business_id: null, is_temporarily_closed: true, temporarily_closed_until: null },
      ],
      error: null,
    });

    const result = await BusinessHoursService.listTemporarilyClosedBusinessIds(["a"]);

    expect(result.data).toBeNull();
    expect(result.error).toBeTruthy();
  });
});
