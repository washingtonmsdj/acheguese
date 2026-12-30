import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 309B (mobilidade2): payload nulo SEM erro nao e prova de
// "nenhuma entrega". Antes, listDeliveries/listStatsRows convertiam
// `data: null` em [] e as contagens convertiam `count: null` em 0 —
// o painel afirmava lista vazia / zero entregas sem nenhuma prova,
// indistinguivel de um vazio real. Contrato: vazio provado ([], 0)
// continua vazio; payload ausente lanca (erro != vazio), como ja
// fazem os erros explicitos do PostgREST nestes metodos.

type Payload = {
  data: unknown[] | null;
  error: { message: string } | null;
  count?: number | null;
};

const queue = vi.hoisted(() => ({ payloads: [] as Payload[] }));

vi.mock("@/integrations/supabase", () => {
  class FakeBuilder implements PromiseLike<Payload> {
    select() {
      return this;
    }
    eq() {
      return this;
    }
    order() {
      return this;
    }
    limit() {
      return this;
    }
    range() {
      return this;
    }
    then<TResult1 = Payload, TResult2 = never>(
      onFulfilled?:
        | ((value: Payload) => TResult1 | PromiseLike<TResult1>)
        | null,
      onRejected?:
        | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
        | null,
    ): Promise<TResult1 | TResult2> {
      const payload = queue.payloads.shift();
      if (!payload) throw new Error("sem payload enfileirado");
      return Promise.resolve(payload).then(onFulfilled, onRejected);
    }
  }
  return { supabase: { from: () => new FakeBuilder() } };
});

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { AdminMotoboyReadService } from "../AdminMotoboyReadService";

beforeEach(() => {
  queue.payloads.length = 0;
});

describe("AdminMotoboyReadService — payload nulo sem erro (onda 309B)", () => {
  it("listDeliveries: data null sem erro lanca, nao vira lista vazia", async () => {
    queue.payloads.push({ data: null, error: null });
    await expect(AdminMotoboyReadService.listDeliveries({})).rejects.toThrow(
      /listDeliveries/,
    );
  });

  it("listDeliveries: [] provado continua []", async () => {
    queue.payloads.push({ data: [], error: null });
    await expect(AdminMotoboyReadService.listDeliveries({})).resolves.toMatchObject(
      { deliveries: [], hasMore: false },
    );
  });

  it("listStatsRows: pagina null sem erro lanca, nao encerra como vazio", async () => {
    queue.payloads.push({ data: null, error: null });
    await expect(AdminMotoboyReadService.listStatsRows()).rejects.toThrow(
      /listStatsRows/,
    );
  });

  it("listStatsRows: [] provado continua []", async () => {
    queue.payloads.push({ data: [], error: null });
    await expect(AdminMotoboyReadService.listStatsRows()).resolves.toEqual([]);
  });

  it("countDeliveredBySource: count null sem erro lanca, nao vira 0", async () => {
    queue.payloads.push({ data: null, error: null, count: null });
    await expect(
      AdminMotoboyReadService.countDeliveredBySource("business", "b1"),
    ).rejects.toThrow(/countDeliveredBySource/);
  });

  it("countDeliveredTotal: count null sem erro lanca, nao vira 0", async () => {
    queue.payloads.push({ data: null, error: null, count: null });
    await expect(AdminMotoboyReadService.countDeliveredTotal()).rejects.toThrow(
      /countDeliveredTotal/,
    );
  });

  it("contagens: 0 provado continua 0", async () => {
    queue.payloads.push(
      { data: null, error: null, count: 0 },
      { data: null, error: null, count: 0 },
    );
    await expect(
      AdminMotoboyReadService.countDeliveredBySource("business", "b1"),
    ).resolves.toBe(0);
    await expect(AdminMotoboyReadService.countDeliveredTotal()).resolves.toBe(
      0,
    );
  });
});
