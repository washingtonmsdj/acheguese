import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 340A: a janela de 200 entregas motoboy era silenciosa —
// fila truncada e fila completa chegavam iguais a tela, que
// afirmava "Entregas (200)" e buscava so na janela sem avisar.
// Contrato: sonda limit+1 prova hasMore; payload invalido e
// erro, nao fila vazia; limit invalido nem chega ao banco.

const state = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  payload: undefined as unknown,
  limits: [] as number[],
  orders: [] as string[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const query: Record<string, unknown> = {};
      let limit = Number.POSITIVE_INFINITY;
      query.select = () => query;
      query.eq = () => query;
      query.order = (column: string) => {
        state.orders.push(column);
        return query;
      };
      query.limit = (value: number) => {
        limit = value;
        state.limits.push(value);
        return query;
      };
      query.then = (resolve: (v: unknown) => void) =>
        resolve({
          data:
            state.payload !== undefined
              ? state.payload
              : state.rows.slice(0, limit),
          error: null,
        });
      return query;
    },
  },
}));

import {
  ADMIN_MOTOBOY_DELIVERY_WINDOW,
  AdminMotoboyReadService,
} from "../AdminMotoboyReadService";

function row(i: number) {
  return {
    id: `ride-${i}`,
    status: "searching_driver",
    source_type: "business",
    source_id: "biz-1",
    recipient_name: `Cliente ${i}`,
    package_size: "small",
    suggested_price: 10,
    created_at: "2026-12-18T00:00:00.000Z",
    updated_at: "2026-12-18T00:00:00.000Z",
    driver_profile_id: null,
    pickup_location_id: null,
    delivery_notes: null,
    failed_delivery_reason: null,
  };
}

beforeEach(() => {
  state.rows = [];
  state.payload = undefined;
  state.limits = [];
  state.orders = [];
});

describe("AdminMotoboyReadService.listDeliveries — janela honesta (onda 340A)", () => {
  it("prova truncamento: 201+ entregas viram 200 + hasMore", async () => {
    state.rows = Array.from({ length: 250 }, (_, i) => row(i));

    const result = await AdminMotoboyReadService.listDeliveries({});

    expect(state.limits).toEqual([ADMIN_MOTOBOY_DELIVERY_WINDOW + 1]);
    expect(result.deliveries).toHaveLength(200);
    expect(result.windowLimit).toBe(200);
    expect(result.hasMore).toBe(true);
    expect(state.orders).toEqual(["created_at", "id"]);
  });

  it("janela exatamente cheia sem linha extra nao afirma truncamento", async () => {
    state.rows = Array.from({ length: 200 }, (_, i) => row(i));

    const result = await AdminMotoboyReadService.listDeliveries({});

    expect(result.deliveries).toHaveLength(200);
    expect(result.hasMore).toBe(false);
  });

  it("fila menor que a janela: completa, hasMore falso", async () => {
    state.rows = [row(1), row(2)];

    const result = await AdminMotoboyReadService.listDeliveries({
      status: "searching_driver",
      limit: 5,
    });

    expect(state.limits).toEqual([6]);
    expect(result.deliveries.map((d) => d.id)).toEqual(["ride-1", "ride-2"]);
    expect(result.hasMore).toBe(false);
  });

  it("payload null e erro, nao fila vazia", async () => {
    state.payload = null;

    await expect(AdminMotoboyReadService.listDeliveries({})).rejects.toThrow(
      "resposta sem payload de linhas",
    );
  });

  it("limit invalido rejeita sem consultar o banco", async () => {
    for (const limit of [0, -1, 1.5, Number.NaN]) {
      await expect(
        AdminMotoboyReadService.listDeliveries({ limit }),
      ).rejects.toThrow(RangeError);
    }
    expect(state.limits).toEqual([]);
  });
});
