import { beforeEach, describe, expect, it, vi } from "vitest";

type Payload = { data: unknown; error: unknown; count?: unknown };
const state = vi.hoisted(() => ({ queue: [] as Payload[] }));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const payload = state.queue.shift() ?? { data: [], error: null, count: 0 };
      const b: Record<string, unknown> = {};
      for (const m of ["select", "update", "eq", "in", "order", "limit"])
        b[m] = vi.fn(() => b);
      b.then = (r: (v: Payload) => unknown) => Promise.resolve(payload).then(r);
      return b;
    }),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { AdminFraudService } from "../AdminFraudService";

const err = { message: "boom", code: "42501" };
const count = (n: unknown, error: unknown = null): Payload => ({
  data: null,
  error,
  count: n,
});

describe("AdminFraudService — erro nao e fila limpa (onda 300A)", () => {
  beforeEach(() => {
    state.queue = [];
  });

  it("getAlerts propaga erro em vez de []", async () => {
    state.queue = [{ data: null, error: err }];
    await expect(AdminFraudService.getAlerts()).rejects.toBe(err);
  });

  it("getAlerts rejeita payload nao-array e devolve lista real", async () => {
    state.queue = [{ data: null, error: null }];
    await expect(AdminFraudService.getAlerts()).rejects.toThrow(/invalida/);
    state.queue = [{ data: [{ id: "a1" }], error: null }];
    await expect(AdminFraudService.getAlerts()).resolves.toEqual([{ id: "a1" }]);
    state.queue = [{ data: [], error: null }];
    await expect(AdminFraudService.getAlerts()).resolves.toEqual([]);
  });

  it("getStats propaga erro de qualquer count em vez de zeros", async () => {
    state.queue = [count(10), count(null, err), count(2)];
    await expect(AdminFraudService.getStats()).rejects.toBe(err);
  });

  it("getStats rejeita count ausente/negativo/inconsistente", async () => {
    state.queue = [count(null), count(0), count(0)];
    await expect(AdminFraudService.getStats()).rejects.toThrow(/invalida/);
    state.queue = [count(-1), count(0), count(0)];
    await expect(AdminFraudService.getStats()).rejects.toThrow(/invalida/);
    state.queue = [count(3), count(4), count(0)];
    await expect(AdminFraudService.getStats()).rejects.toThrow(/inconsistente/);
  });

  it("getStats devolve contagens reais, inclusive zero lido", async () => {
    state.queue = [count(10), count(4), count(2)];
    await expect(AdminFraudService.getStats()).resolves.toEqual({
      total: 10,
      pending: 4,
      critical: 2,
    });
    state.queue = [count(0), count(0), count(0)];
    await expect(AdminFraudService.getStats()).resolves.toEqual({
      total: 0,
      pending: 0,
      critical: 0,
    });
  });
});
