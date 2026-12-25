import { beforeEach, describe, expect, it, vi } from "vitest";

// ONDA 333B — lista de dispositivos push não pode trazer as chaves de
// inscrição (p256dh/auth) de todos os dispositivos para o navegador:
// endpoint + chaves = capacidade de enviar push ao aparelho. A UI só usa
// id/endpoint/device_name/created_at (e user_id/is_active para a amarra
// de dono da 312B).

const state = vi.hoisted(() => ({
  selectArg: null as string | null,
  result: { data: [] as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["eq", "order"]) b[m] = vi.fn(() => b);
      b.select = vi.fn((arg: string) => {
        state.selectArg = arg;
        return b;
      });
      b.then = (r: (v: { data: unknown; error: unknown }) => unknown) =>
        Promise.resolve(state.result).then(r);
      return b;
    }),
    functions: { invoke: vi.fn() },
  },
  readSupabaseFunctionHttpErrorBody: vi.fn(async () => null),
  resolveSupabaseFunctionErrorMessage: vi.fn(async () => null),
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { PushService } from "../PushService";

const ROW = {
  id: "11111111-1111-4111-8111-111111111111",
  user_id: "22222222-2222-4222-8222-222222222222",
  endpoint: "https://push.example/sub/abc",
  p256dh: "chave-publica-do-aparelho",
  auth: "segredo-de-autenticacao",
  user_agent: "Mozilla/5.0 (aparelho alheio)",
  device_name: "Android",
  is_active: true,
  created_at: "2026-12-01T00:00:00.000Z",
  last_used_at: "2026-12-02T00:00:00.000Z",
};

describe("lista push sem chaves de inscricao (onda 333b)", () => {
  beforeEach(() => {
    state.selectArg = null;
    state.result = { data: [ROW], error: null };
  });

  it("pede só as colunas que a UI usa, nunca select('*')", async () => {
    await PushService.getSubscriptions(ROW.user_id);
    expect(state.selectArg).not.toBe("*");
    expect(state.selectArg).not.toContain("p256dh");
    expect(state.selectArg).not.toContain("auth");
    expect(state.selectArg).not.toContain("user_agent");
    for (const col of ["id", "user_id", "endpoint", "device_name", "is_active", "created_at"]) {
      expect(state.selectArg).toContain(col);
    }
  });

  it("projeta a linha: chaves/user_agent não vazam mesmo se o servidor devolver", async () => {
    const [sub] = await PushService.getSubscriptions(ROW.user_id);
    expect(sub).toEqual({
      id: ROW.id,
      user_id: ROW.user_id,
      endpoint: ROW.endpoint,
      device_name: ROW.device_name,
      is_active: true,
      created_at: ROW.created_at,
    });
    expect(sub).not.toHaveProperty("p256dh");
    expect(sub).not.toHaveProperty("auth");
  });

  it("lista vazia legítima e erro do servidor inalterados", async () => {
    state.result = { data: [], error: null };
    await expect(PushService.getSubscriptions(ROW.user_id)).resolves.toEqual([]);
    const boom = new Error("db down");
    state.result = { data: null, error: boom };
    await expect(PushService.getSubscriptions(ROW.user_id)).rejects.toBe(boom);
  });
});
