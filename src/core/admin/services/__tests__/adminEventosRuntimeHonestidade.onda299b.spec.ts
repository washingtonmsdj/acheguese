import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 299B: metricas de eventos do dashboard admin
// (AdminEventsRuntimeService, irmao nao coberto do
// AdminEventsService da 297B) afirmavam zero/vazio falso:
// count exato ausente virava 0, data ausente virava [], periodo
// invalido/invertido virava janela vazia, limite cru truncava e
// created_at invalido sumia do grafico em silencio.

type Payload = {
  data: unknown;
  error: { message: string } | null;
  count: number | null;
};

const fake = vi.hoisted(() => ({
  payload: { data: [], error: null, count: 0 } as Payload,
  queries: 0,
  limits: [] as number[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      fake.queries += 1;
      const builder: Record<string, unknown> = {};
      const chain = () => builder;
      builder.select = chain;
      builder.gte = chain;
      builder.lt = chain;
      builder.order = chain;
      builder.range = chain;
      builder.limit = (value: number) => {
        fake.limits.push(value);
        return builder;
      };
      builder.then = (
        resolve: (value: Payload) => unknown,
        reject: (reason: unknown) => unknown,
      ) => Promise.resolve(fake.payload).then(resolve, reject);
      return builder;
    },
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

import { adminEventsRuntimeService } from "@/core/admin/services/AdminEventsRuntimeService";

const start = new Date("2026-12-01T00:00:00.000Z");
const end = new Date("2026-12-08T00:00:00.000Z");

beforeEach(() => {
  fake.payload = { data: [], error: null, count: 0 };
  fake.queries = 0;
  fake.limits = [];
});

describe("onda299b AdminEventsRuntimeService honestidade", () => {
  it("count exato ausente lanca, nao vira zero", async () => {
    fake.payload = { data: null, error: null, count: null };
    await expect(adminEventsRuntimeService.getTotalEventsCount()).rejects.toThrow(
      /total nao retornado/,
    );
    await expect(
      adminEventsRuntimeService.getEventsCreatedInPeriod(start, end),
    ).rejects.toThrow(/total nao retornado/);
  });

  it("zero honesto quando o servidor responde zero", async () => {
    fake.payload = { data: null, error: null, count: 0 };
    await expect(adminEventsRuntimeService.getTotalEventsCount()).resolves.toBe(0);
    fake.payload = { data: null, error: null, count: 7 };
    await expect(
      adminEventsRuntimeService.getEventsCreatedInPeriod(start, end),
    ).resolves.toBe(7);
  });

  it("periodo invalido ou invertido lanca sem consultar", async () => {
    await expect(
      adminEventsRuntimeService.getEventsCreatedInPeriod(end, start),
    ).rejects.toThrow(/periodo invalido/);
    await expect(
      adminEventsRuntimeService.getEventsCreatedAtInPeriod(
        new Date("invalida"),
        end,
      ),
    ).rejects.toThrow(/periodo invalido/);
    expect(fake.queries).toBe(0);
  });

  it("data ausente lanca, nao vira lista vazia", async () => {
    fake.payload = { data: null, error: null, count: null };
    await expect(
      adminEventsRuntimeService.getEventsCreatedAtInPeriod(start, end),
    ).rejects.toThrow(/linhas nao retornadas/);
    await expect(adminEventsRuntimeService.getRecentEvents()).rejects.toThrow(
      /linhas nao retornadas/,
    );
  });

  it("created_at invalido lanca em vez de sumir do grafico", async () => {
    fake.payload = {
      data: [{ created_at: "2026-12-02T00:00:00.000Z" }, { created_at: "lixo" }],
      error: null,
      count: null,
    };
    await expect(
      adminEventsRuntimeService.getEventsCreatedAtInPeriod(start, end),
    ).rejects.toThrow(/created_at invalido/);
  });

  it("vazio honesto e timestamps validos passam", async () => {
    fake.payload = { data: [], error: null, count: null };
    await expect(
      adminEventsRuntimeService.getEventsCreatedAtInPeriod(start, end),
    ).resolves.toEqual([]);
    await expect(adminEventsRuntimeService.getRecentEvents(5)).resolves.toEqual([]);
    expect(fake.limits).toEqual([5]);
  });

  it("limite invalido lanca sem consultar", async () => {
    for (const limit of [0, -1, 1.5, Number.NaN, 1001]) {
      await expect(adminEventsRuntimeService.getRecentEvents(limit)).rejects.toThrow(
        /limite invalido/,
      );
    }
    expect(fake.queries).toBe(0);
  });

  it("erro do servidor propaga", async () => {
    fake.payload = { data: null, error: { message: "boom" }, count: null };
    await expect(adminEventsRuntimeService.getTotalEventsCount()).rejects.toEqual({
      message: "boom",
    });
  });
});
