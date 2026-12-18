import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 319A — painel AdminEventos (AdminEventsService):
// - getAllEvents: data nula sem erro virava lista vazia inventada e
//   count nulo virava "Total: 0" mesmo com linhas na tela; status
//   fora do contrato (coluna texto livre) era cast cego e renderizava
//   rotulo undefined; participantes impossiveis passavam como fato.
// - cancelEvent/markAsCompleted nao tinham pre-condicao de status:
//   lista velha cancelava evento concluido e concluia evento
//   cancelado; ack conferia so "alguma linha", nao id/status
//   comandados. deleteEvent idem no ack.
// - getStats escondia status desconhecido do somatorio de buckets.
// - getEventById engolia erro do organizador; updateEvent aceitava
//   payload vazio/status invalido e ack de outro evento.

type Payload = {
  data: unknown;
  error: { message: string } | null;
  count?: number | null;
};

const state = vi.hoisted(() => ({
  queue: [] as Payload[],
  eqCalls: [] as Array<[string, unknown]>,
  updateCalls: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => {
      const b: Record<string, unknown> = {};
      for (const m of ["select", "delete", "order", "range", "ilike"]) {
        b[m] = vi.fn(() => b);
      }
      b.update = vi.fn((values: Record<string, unknown>) => {
        state.updateCalls.push(values);
        return b;
      });
      b.eq = vi.fn((column: string, value: unknown) => {
        state.eqCalls.push([column, value]);
        return b;
      });
      b.single = vi.fn(async () => state.queue.shift());
      b.maybeSingle = vi.fn(async () => state.queue.shift());
      b.then = (resolve: (v: Payload) => unknown) =>
        Promise.resolve(state.queue.shift() as Payload).then(resolve);
      return b;
    }),
    rpc: vi.fn(),
  },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/community-events", () => ({ eventMutationService: {} }));

import { adminEventsService } from "../AdminEventsService";

const eventRow = (overrides: Record<string, unknown> = {}) => ({
  id: "e1",
  title: "Feira",
  description: null,
  date: "2026-12-20",
  location: "Praca",
  location_id: null,
  organizer_profile_id: "p1",
  category: "feira",
  image_url: null,
  max_participants: 100,
  current_participants: 10,
  status: "upcoming",
  created_at: "2026-12-01",
  updated_at: "2026-12-01",
  latitude: null,
  longitude: null,
  coordinate_source: null,
  organizer: { name: "Org", avatar_url: null },
  ...overrides,
});

beforeEach(() => {
  state.queue = [];
  state.eqCalls = [];
  state.updateCalls = [];
});

describe("AdminEventsService.getAllEvents (319A)", () => {
  it("lista valida devolve total provado e status normalizado", async () => {
    state.queue = [
      { data: [eventRow({ status: " UPCOMING " })], error: null, count: 41 },
    ];
    const result = await adminEventsService.getAllEvents({ page: 1, limit: 20 });
    expect(result.total).toBe(41);
    expect(result.totalPages).toBe(3);
    expect(result.data[0]?.status).toBe("upcoming");
  });

  it("status fora do contrato vira unknown, nunca rotulo undefined", async () => {
    state.queue = [
      { data: [eventRow({ status: "publicado" })], error: null, count: 1 },
    ];
    const result = await adminEventsService.getAllEvents({});
    expect(result.data[0]?.status).toBe("unknown");
  });

  it("count nulo com linhas na tela nao vira Total 0 inventado", async () => {
    state.queue = [{ data: [eventRow()], error: null, count: null }];
    await expect(adminEventsService.getAllEvents({})).rejects.toThrow(
      /total nao provado/,
    );
  });

  it("data nula sem erro nao vira lista vazia inventada", async () => {
    state.queue = [{ data: null, error: null, count: 0 }];
    await expect(adminEventsService.getAllEvents({})).rejects.toThrow(
      /malformado/,
    );
  });

  it("vazio provado (data [] + count 0) segue vazio", async () => {
    state.queue = [{ data: [], error: null, count: 0 }];
    const result = await adminEventsService.getAllEvents({});
    expect(result).toMatchObject({ data: [], total: 0, totalPages: 0 });
  });

  it("participantes impossiveis lancam em vez de virar fato", async () => {
    state.queue = [
      { data: [eventRow({ current_participants: -3 })], error: null, count: 1 },
    ];
    await expect(adminEventsService.getAllEvents({})).rejects.toThrow(
      /impossivel/,
    );
  });

  it("paginacao invalida lanca antes de consultar", async () => {
    await expect(
      adminEventsService.getAllEvents({ page: 0 }),
    ).rejects.toThrow(/paginacao invalida/);
    await expect(
      adminEventsService.getAllEvents({ limit: Number.NaN }),
    ).rejects.toThrow(/paginacao invalida/);
  });
});

describe("AdminEventsService mutacoes (319A)", () => {
  it("cancelar exige upcoming e ack exato id+status", async () => {
    state.queue = [{ data: [{ id: "e1", status: "cancelled" }], error: null }];
    await expect(adminEventsService.cancelEvent("e1")).resolves.toBe(true);
    expect(state.eqCalls).toContainEqual(["id", "e1"]);
    expect(state.eqCalls).toContainEqual(["status", "upcoming"]);
  });

  it("cancelar sem linha (ja concluido/inexistente) e erro, nao sucesso", async () => {
    state.queue = [{ data: [], error: null }];
    await expect(adminEventsService.cancelEvent("e1")).rejects.toThrow(
      /sem permissao/,
    );
  });

  it("ack de outro evento nao prova o cancelamento comandado", async () => {
    state.queue = [{ data: [{ id: "outro", status: "cancelled" }], error: null }];
    await expect(adminEventsService.cancelEvent("e1")).rejects.toThrow(
      /ack nao prova/,
    );
  });

  it("concluir exige ongoing e ack com status completed", async () => {
    state.queue = [{ data: [{ id: "e1", status: "ongoing" }], error: null }];
    await expect(adminEventsService.markAsCompleted("e1")).rejects.toThrow(
      /ack nao prova/,
    );
    expect(state.eqCalls).toContainEqual(["status", "ongoing"]);
  });

  it("excluir com ack duplicado/outro id e erro", async () => {
    state.queue = [{ data: [{ id: "e1" }, { id: "e2" }], error: null }];
    await expect(adminEventsService.deleteEvent("e1")).rejects.toThrow(
      /ack nao prova/,
    );
  });
});

describe("AdminEventsService stats/detalhe/update (319A)", () => {
  it("getStats conta status desconhecido em bucket proprio", async () => {
    state.queue = [
      {
        data: [
          { status: "upcoming" },
          { status: "lixo" },
          { status: null },
          { status: "completed" },
        ],
        error: null,
      },
    ];
    const stats = await adminEventsService.getStats();
    expect(stats).toEqual({
      total: 4,
      upcoming: 1,
      ongoing: 0,
      completed: 1,
      cancelled: 0,
      unknown: 2,
    });
  });

  it("getEventById propaga erro do organizador", async () => {
    state.queue = [
      { data: eventRow(), error: null },
      { data: null, error: { message: "boom" } },
    ];
    await expect(adminEventsService.getEventById("e1")).rejects.toMatchObject({
      message: "boom",
    });
  });

  it("updateEvent sem alteracao ou com status invalido nao grava", async () => {
    await expect(
      adminEventsService.updateEvent("e1", {}),
    ).rejects.toThrow(/nenhuma alteracao/);
    await expect(
      adminEventsService.updateEvent("e1", {
        status: "publicado" as never,
      }),
    ).rejects.toThrow(/status invalido/);
    expect(state.updateCalls).toEqual([]);
  });

  it("updateEvent com ack de outro evento e erro", async () => {
    state.queue = [{ data: eventRow({ id: "outro" }), error: null }];
    await expect(
      adminEventsService.updateEvent("e1", { title: "Novo" }),
    ).rejects.toThrow(/ack nao prova/);
  });
});
