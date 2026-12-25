import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 305B — Mobilidade-2 (admin/analytics de motoristas).
// Defeito: payload nulo sem erro virava "nenhum motorista"
// (`data ?? []`), `is_verified` ausente/lixo virava "não
// verificado" (`?? false`, embora a coluna seja boolean não
// anulável no schema gerado), perfil ausente no inner join
// virava o nome inventado "Motorista" e linhas duplicadas ou
// de outro motorista entravam na métrica/ranking em silêncio.
// Erro/malformação não é vazio nem fato inventado: lança.

type Payload = { data: unknown; error: { message: string } | null };

const store = vi.hoisted(() => ({
  payloads: [] as Payload[],
  queries: 0,
}));

class FakeBuilder implements PromiseLike<Payload> {
  select() {
    return this;
  }
  in() {
    return this;
  }
  order() {
    return this;
  }
  range() {
    return this;
  }
  then<TResult1 = Payload, TResult2 = never>(
    onfulfilled?:
      | ((value: Payload) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    const payload = store.payloads[store.queries] ?? {
      data: [],
      error: null,
    };
    store.queries += 1;
    return Promise.resolve(payload).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: () => new FakeBuilder() },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { AdminMobilityAnalyticsDriverReadService } from "../AdminMobilityAnalyticsDriverReadService";

const ID_A = "00000000-0000-4000-8000-00000000000a";
const ID_B = "00000000-0000-4000-8000-00000000000b";

function metricRow(overrides: Record<string, unknown> = {}) {
  return { profile_id: ID_A, is_verified: true, ...overrides };
}

function directoryRow(overrides: Record<string, unknown> = {}) {
  return {
    profile_id: ID_A,
    profiles: { name: "Ana", display_name: null, avatar_url: null },
    ...overrides,
  };
}

beforeEach(() => {
  store.payloads = [];
  store.queries = 0;
});

describe("AdminMobilityAnalyticsDriverReadService — honestidade (305B)", () => {
  it("payload nulo sem erro lança nos dois métodos (não é vazio)", async () => {
    store.payloads = [{ data: null, error: null }];
    await expect(
      AdminMobilityAnalyticsDriverReadService.listMetricRows(),
    ).rejects.toThrow();

    store.payloads = [{ data: null, error: null }];
    store.queries = 0;
    await expect(
      AdminMobilityAnalyticsDriverReadService.listDirectory([ID_A]),
    ).rejects.toThrow();
  });

  it("payload não-lista na 2ª página lança sem devolver parcial", async () => {
    const fullPage = Array.from({ length: 1000 }, (_, i) => ({
      profile_id: `id-${i}`,
      is_verified: i % 2 === 0,
    }));
    store.payloads = [
      { data: fullPage, error: null },
      { data: null, error: null },
    ];
    await expect(
      AdminMobilityAnalyticsDriverReadService.listMetricRows(),
    ).rejects.toThrow();
  });

  it("vazio comprovado continua []", async () => {
    store.payloads = [{ data: [], error: null }];
    await expect(
      AdminMobilityAnalyticsDriverReadService.listMetricRows(),
    ).resolves.toEqual([]);
  });

  it("is_verified ausente/nulo/string lança (não inventa não-verificado)", async () => {
    for (const bad of [undefined, null, "true", 1]) {
      store.payloads = [
        { data: [metricRow({ is_verified: bad })], error: null },
      ];
      store.queries = 0;
      await expect(
        AdminMobilityAnalyticsDriverReadService.listMetricRows(),
      ).rejects.toThrow();
    }
  });

  it("profile_id vazio/ausente e duplicado lançam na métrica", async () => {
    for (const rows of [
      [metricRow({ profile_id: "" })],
      [metricRow({ profile_id: null })],
      [metricRow(), metricRow({ is_verified: false })],
    ]) {
      store.payloads = [{ data: rows, error: null }];
      store.queries = 0;
      await expect(
        AdminMobilityAnalyticsDriverReadService.listMetricRows(),
      ).rejects.toThrow();
    }
  });

  it("caminho feliz da métrica preserva id e verificação provados", async () => {
    store.payloads = [
      {
        data: [metricRow(), metricRow({ profile_id: ID_B, is_verified: false })],
        error: null,
      },
    ];
    await expect(
      AdminMobilityAnalyticsDriverReadService.listMetricRows(),
    ).resolves.toEqual([
      { id: ID_A, is_verified: true },
      { id: ID_B, is_verified: false },
    ]);
  });

  it("perfil ausente no inner join lança (não inventa 'Motorista')", async () => {
    for (const profiles of [null, [], [{ name: "Ana" }, { name: "Bia" }]]) {
      store.payloads = [
        { data: [directoryRow({ profiles })], error: null },
      ];
      store.queries = 0;
      await expect(
        AdminMobilityAnalyticsDriverReadService.listDirectory([ID_A]),
      ).rejects.toThrow();
    }
  });

  it("nome/display/avatar malformados lançam; display vazio cai para name provado", async () => {
    for (const profiles of [
      { name: "", display_name: null, avatar_url: null },
      { name: null, display_name: null, avatar_url: null },
      { name: "Ana", display_name: 42, avatar_url: null },
      { name: "Ana", display_name: null, avatar_url: 42 },
    ]) {
      store.payloads = [
        { data: [directoryRow({ profiles })], error: null },
      ];
      store.queries = 0;
      await expect(
        AdminMobilityAnalyticsDriverReadService.listDirectory([ID_A]),
      ).rejects.toThrow();
    }

    store.payloads = [
      {
        data: [
          directoryRow({
            profiles: { name: "Ana", display_name: "  ", avatar_url: null },
          }),
        ],
        error: null,
      },
    ];
    store.queries = 0;
    const directory =
      await AdminMobilityAnalyticsDriverReadService.listDirectory([ID_A]);
    expect(directory[0].name).toBe("Ana");
  });

  it("linha de motorista não pedido ou duplicada lança no diretório", async () => {
    for (const rows of [
      [directoryRow({ profile_id: ID_B })],
      [directoryRow(), directoryRow()],
    ]) {
      store.payloads = [{ data: rows, error: null }];
      store.queries = 0;
      await expect(
        AdminMobilityAnalyticsDriverReadService.listDirectory([ID_A]),
      ).rejects.toThrow();
    }
  });

  it("id pedido malformado lança sem consultar; lista vazia não consulta", async () => {
    await expect(
      AdminMobilityAnalyticsDriverReadService.listDirectory([""]),
    ).rejects.toThrow();
    expect(store.queries).toBe(0);

    await expect(
      AdminMobilityAnalyticsDriverReadService.listDirectory([]),
    ).resolves.toEqual([]);
    expect(store.queries).toBe(0);
  });

  it("caminho feliz do diretório usa display_name provado", async () => {
    store.payloads = [
      {
        data: [
          directoryRow({
            profiles: {
              name: "Ana Silva",
              display_name: "Ana",
              avatar_url: "https://example.test/a.png",
            },
          }),
        ],
        error: null,
      },
    ];
    await expect(
      AdminMobilityAnalyticsDriverReadService.listDirectory([ID_A, ID_A]),
    ).resolves.toEqual([
      {
        id: ID_A,
        name: "Ana",
        profile: { name: "Ana", avatar_url: "https://example.test/a.png" },
      },
    ]);
  });
});
