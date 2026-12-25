import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 297B — Admin de eventos: filtro/busca nao pode mentir.
// - Busca sem caractere pesquisavel (";--", "%") saneava para
//   padrao nulo e a consulta saia SEM filtro: a lista inteira era
//   exibida como resultado da busca (risco de cancelar/excluir o
//   evento errado).
// - Status fora do dominio, pagina/limite invalidos e count exato
//   ausente viravam lista vazia / "Total: 0" / range quebrado.
// - getEventById descartava o erro do organizador e exibia
//   ausencia ("-") onde houve falha de leitura.

type Payload = {
  data: unknown;
  error: { message: string; code?: string } | null;
  count?: number | null;
};

const store = vi.hoisted(() => ({
  fromCalls: [] as string[],
  eqCalls: [] as Array<[string, unknown]>,
  ilikeCalls: [] as Array<[string, string]>,
  rangeCalls: [] as Array<[number, number]>,
  listPayload: { data: [], error: null, count: 0 } as Payload,
  singleByTable: {} as Record<string, Payload>,
}));

class FakeBuilder implements PromiseLike<Payload> {
  constructor(private readonly table: string) {}
  select() {
    return this;
  }
  eq(column: string, value: unknown) {
    store.eqCalls.push([column, value]);
    return this;
  }
  ilike(column: string, pattern: string) {
    store.ilikeCalls.push([column, pattern]);
    return this;
  }
  order() {
    return this;
  }
  range(from: number, to: number) {
    store.rangeCalls.push([from, to]);
    return this;
  }
  maybeSingle() {
    return Promise.resolve(
      store.singleByTable[this.table] ?? { data: null, error: null },
    );
  }
  single() {
    return this.maybeSingle();
  }
  then<TResult1 = Payload, TResult2 = never>(
    onfulfilled?:
      | ((value: Payload) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?:
      | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
      | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(store.listPayload).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      store.fromCalls.push(table);
      return new FakeBuilder(table);
    },
  },
}));

vi.mock("@/core/community-events", () => ({
  eventMutationService: { leaveEvent: vi.fn() },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { adminEventsService } from "../AdminEventsService";

const eventRow = {
  id: "evt-1",
  title: "Feira local",
  description: null,
  date: "2026-12-20T12:00:00Z",
  location: null,
  location_id: null,
  organizer_profile_id: "profile-1",
  category: "feira",
  image_url: null,
  max_participants: null,
  current_participants: 3,
  status: "upcoming",
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-01T00:00:00Z",
  latitude: null,
  longitude: null,
  coordinate_source: null,
};

beforeEach(() => {
  store.fromCalls = [];
  store.eqCalls = [];
  store.ilikeCalls = [];
  store.rangeCalls = [];
  store.listPayload = { data: [], error: null, count: 0 };
  store.singleByTable = {};
});

describe("AdminEventsService.getAllEvents — onda 297B", () => {
  it.each([";--", "%", "___", "  --  "])(
    "busca impesquisavel %j devolve vazio honesto sem consultar (nunca lista sem filtro)",
    async (search) => {
      store.listPayload = { data: [eventRow], error: null, count: 1 };
      const result = await adminEventsService.getAllEvents({ search });
      expect(result).toEqual({ data: [], total: 0, page: 1, totalPages: 0 });
      expect(store.fromCalls).toEqual([]);
    },
  );

  it("busca valida filtra por titulo e pagina com total exato", async () => {
    store.listPayload = { data: [eventRow], error: null, count: 41 };
    const result = await adminEventsService.getAllEvents({
      page: 2,
      limit: 20,
      search: "feira",
      status: "upcoming",
      category: " feira ",
    });
    // Padrao insensivel a acento do SSOT (buildSafeILikePattern).
    expect(store.ilikeCalls).toEqual([["title", "%f__r_%"]]);
    expect(store.eqCalls).toEqual([
      ["status", "upcoming"],
      ["category", "feira"],
    ]);
    expect(store.rangeCalls).toEqual([[20, 39]]);
    expect(result.total).toBe(41);
    expect(result.totalPages).toBe(3);
    expect(result.data[0]?.title).toBe("Feira local");
  });

  it("status fora do dominio lanca sem consultar (nao e lista vazia)", async () => {
    await expect(
      adminEventsService.getAllEvents({ status: "publicado" }),
    ).rejects.toThrow(/status invalido/);
    expect(store.fromCalls).toEqual([]);
  });

  it.each([
    { page: 0 },
    { page: -1 },
    { page: 1.5 },
    { page: Number.NaN },
    { limit: 0 },
    { limit: -5 },
    { limit: 2.5 },
    { limit: 1001 },
  ])("paginacao invalida %j lanca sem consultar", async (options) => {
    await expect(adminEventsService.getAllEvents(options)).rejects.toThrow(
      /invalida|invalido/,
    );
    expect(store.fromCalls).toEqual([]);
  });

  it("count exato ausente com linhas lanca (nunca Total: 0)", async () => {
    store.listPayload = { data: [eventRow], error: null, count: null };
    await expect(adminEventsService.getAllEvents({})).rejects.toThrow(
      /total nao retornado/,
    );
  });

  it("vazio real segue vazio com total zero", async () => {
    const result = await adminEventsService.getAllEvents({});
    expect(result).toEqual({ data: [], total: 0, page: 1, totalPages: 0 });
  });
});

describe("AdminEventsService.getEventById — onda 297B", () => {
  it("erro ao ler organizador propaga (nao vira sem organizador)", async () => {
    store.singleByTable = {
      events: { data: eventRow, error: null },
      profiles: { data: null, error: { message: "falha de leitura" } },
    };
    await expect(adminEventsService.getEventById("evt-1")).rejects.toEqual({
      message: "falha de leitura",
    });
  });

  it("organizador ausente de verdade resolve sem nome", async () => {
    store.singleByTable = {
      events: { data: eventRow, error: null },
      profiles: { data: null, error: null },
    };
    const result = await adminEventsService.getEventById("evt-1");
    expect(result?.id).toBe("evt-1");
    expect(result?.organizer_name).toBeUndefined();
  });

  it("evento ausente segue null sem ler organizador", async () => {
    store.singleByTable = { events: { data: null, error: null } };
    await expect(adminEventsService.getEventById("evt-x")).resolves.toBeNull();
    expect(store.fromCalls).toEqual(["events"]);
  });
});
