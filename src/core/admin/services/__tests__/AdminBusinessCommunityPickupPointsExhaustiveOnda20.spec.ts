import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 20: a familia "lista derivada com teto silencioso"
// (ondas 6/7/9/10b/11-19) em tres superficies que nenhuma onda
// admin tinha auditado:
//
// - `AdminPickupPointsService.getAllPickupPoints()` — consulta
//   unica com ordem mas sem `.range()`: o PostgREST corta em
//   1.000 linhas e os pontos de embarque alem da janela sumiam
//   da tela AdminPontosEmbarque em silencio.
// - `getBusinessClaims()` (business.admin, atras de
//   `AdminBusinessService.getBusinessClaims`, tela
//   AdminReivindicacoes) — consulta unica sem range nem limite
//   declarado: reivindicacoes alem de 1.000 sumiam da fila de
//   moderacao em silencio.
// - `AdminCommunityService.getAllProfessionals()` — o nome
//   promete TODOS, mas delegava pra `getProfessionals`, a
//   primeira pagina do contrato publico de listagem
//   (`PAGINATION.DEFAULT_LIMIT` = 20): a tela AdminServicos
//   recebia no maximo 20 profissionais.
//
// O contrato novo: as tres leituras esgotam o conjunto filtrado
// — pickup points e claims paginam com `.range()` (ordem estavel
// com desempate por id) e profissionais paginam pelo contrato
// paginado do dono (`getProfessionalsList`) ate
// `nextPage === undefined`. Erro em qualquer pagina preserva a
// postura historica de cada metodo (pickup points lanca; claims
// devolve []; profissionais propagam desde a 309A) — nada de lista parcial
// disfarcada de completa.
//
// Auditados e limpos na mesma passagem (registrados no
// relatorio): AdminPrivacyRequestsService (paginacao declarada
// page/pageSize no broker), OperationalDiagnosticsService
// (count exato com head por tabela), AdminDataService
// (getAllUsers com paginacao declarada; getUserDetails sao
// leituras por sujeito), getBusinessReviews (limite declarado
// do dono, 50 via normalizeLimit).
//
// O fake emula a semantica do PostgREST sobre datasets em
// memoria — inclusive o teto padrao de 1.000 linhas de uma
// consulta sem range/limit, que e o que torna o defeito real
// provavel: contra o codigo antigo, os testes de esgotamento
// falham com os numeros da janela, nao por string.

type Row = Record<string, unknown>;

type QueryPayload = {
  data: Row[] | null;
  error: { message?: string | null } | null;
  count?: number | null;
};

const POSTGREST_DEFAULT_MAX_ROWS = 1000;

const dbState = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  queries: {} as Record<string, number>,
  failAfterQueries: {} as Record<string, number | null>,
}));

class FakeBuilder implements PromiseLike<QueryPayload> {
  private filters: Array<(row: Row) => boolean> = [];
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private rangeSpec: [number, number] | null = null;
  private columns = "*";

  constructor(private table: string) {}

  select(columns?: string) {
    this.columns = columns ?? "*";
    return this;
  }

  insert(_values: Record<string, unknown> | readonly Record<string, unknown>[]) {
    return this;
  }

  update(_values: Record<string, unknown>) {
    return this;
  }

  delete() {
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  order(column: string, options?: { ascending: boolean }) {
    this.orders.push({ column, ascending: options?.ascending !== false });
    return this;
  }

  range(from: number, to: number) {
    this.rangeSpec = [from, to];
    return this;
  }

  private execute(): QueryPayload {
    dbState.queries[this.table] = (dbState.queries[this.table] ?? 0) + 1;
    const failAfter = dbState.failAfterQueries[this.table] ?? null;
    if (failAfter !== null && dbState.queries[this.table] > failAfter) {
      return { data: null, error: { message: "falha simulada" }, count: null };
    }

    const filtered = (dbState.tables[this.table] ?? []).filter((row) =>
      this.filters.every((matches) => matches(row)),
    );

    const sorted = [...filtered].sort((a, b) => {
      for (const spec of this.orders) {
        const av = a[spec.column];
        const bv = b[spec.column];
        if (av === bv) continue;
        const cmp = String(av ?? "") < String(bv ?? "") ? -1 : 1;
        return spec.ascending ? cmp : -cmp;
      }
      return 0;
    });

    let sliced: Row[];
    if (this.rangeSpec) {
      sliced = sorted.slice(this.rangeSpec[0], this.rangeSpec[1] + 1);
    } else {
      // Sem range/limit, o PostgREST aplica o teto padrao da
      // requisicao: e este corte que o codigo antigo sofria
      // em silencio.
      sliced = sorted.slice(0, POSTGREST_DEFAULT_MAX_ROWS);
    }

    const projected = sliced.map((row) => {
      const columns = this.columns.trim();
      if (columns === "*" || columns.includes("(")) return { ...row };
      const out: Row = {};
      for (const column of columns.split(",").map((c) => c.trim())) {
        out[column] = row[column] ?? null;
      }
      return out;
    });

    return { data: projected, error: null, count: projected.length };
  }

  then<TResult1 = QueryPayload, TResult2 = never>(
    onfulfilled?:
      | ((value: QueryPayload) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?:
      | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
      | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => new FakeBuilder(table),
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {},
}));

vi.mock("@/core/analytics/AnalyticsService", () => ({
  AnalyticsService: {},
}));

vi.mock("@/core/reviews/services/ReviewsService", () => ({
  ReviewsService: {},
}));

vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: vi.fn(),
  invokeSupabaseBrokerCommand: vi.fn(),
}));

vi.mock("@/core/business/services/couponDiscount", () => ({
  sanitizeCouponCount: (value: unknown) => value,
}));

// Dono de profissionais com a semantica real dos dois contratos:
// `getProfessionals` devolve so a primeira pagina (20) e
// `getProfessionalsList` pagina com nextPage ate esgotar.
const PROFESSIONAL_PAGE_SIZE = 20;

const proState = vi.hoisted(() => ({
  total: 0,
  failAtPage: null as number | null,
}));

vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: {
    getProfessionals: vi.fn(async () => {
      const items = [];
      for (let i = 0; i < Math.min(PROFESSIONAL_PAGE_SIZE, proState.total); i += 1) {
        items.push({ id: `pro-${i}` });
      }
      return items;
    }),
    getProfessionalsList: vi.fn(
      async ({ pageParam = 0 }: { pageParam?: number }) => {
        if (proState.failAtPage !== null && pageParam === proState.failAtPage) {
          throw new Error("Erro ao carregar profissionais");
        }
        const offset = pageParam * PROFESSIONAL_PAGE_SIZE;
        const items = [];
        for (
          let i = offset;
          i < Math.min(offset + PROFESSIONAL_PAGE_SIZE, proState.total);
          i += 1
        ) {
          items.push({ id: `pro-${i}` });
        }
        const hasMore = offset + items.length < proState.total;
        return {
          professionals: items,
          nextPage: hasMore ? pageParam + 1 : undefined,
        };
      },
    ),
  },
}));

import { adminPickupPointsService } from "../AdminPickupPointsService";
import { adminCommunityService } from "../AdminCommunityService";
import { getBusinessClaims } from "../../../business/services/business.admin";

function isoAt(minutes: number): string {
  return new Date(Date.UTC(2026, 0, 1) + minutes * 60_000).toISOString();
}

function pickupPoint(id: number, overrides: Partial<Row> = {}): Row {
  return {
    id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
    location_id: "loc-a",
    name: `Ponto ${id}`,
    description: null,
    address: "Rua X",
    latitude: -12.97,
    longitude: -38.5,
    type: "bus_stop",
    capacity: 10,
    has_shelter: true,
    has_bench: true,
    has_lighting: false,
    accessibility: false,
    active: true,
    photo_url: null,
    notes: null,
    created_at: isoAt(id),
    updated_at: isoAt(id),
    location: { name: "Local A" },
    ...overrides,
  };
}

function claim(id: number, overrides: Partial<Row> = {}): Row {
  return {
    id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
    status: "pendente",
    user_id: `user-${id}`,
    business_id: `biz-${id}`,
    created_at: isoAt(id),
    ...overrides,
  };
}

beforeEach(() => {
  dbState.tables = {};
  dbState.queries = {};
  dbState.failAfterQueries = {};
  proState.total = 0;
  proState.failAtPage = null;
});

describe("AdminPickupPointsService.getAllPickupPoints — esgotamento (onda 20)", () => {
  it("lista todos os pontos alem do teto de 1000 do PostgREST, mais novos primeiro", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 2600; i += 1) rows.push(pickupPoint(i));
    dbState.tables["pickup_points"] = rows;

    const points = await adminPickupPointsService.getAllPickupPoints();

    expect(points).toHaveLength(2600);
    expect(points[0].created_at).toBe(isoAt(2599));
    expect(points[2599].created_at).toBe(isoAt(0));
  });

  it("filtra por localidade e esgota o subconjunto filtrado", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 1500; i += 1) rows.push(pickupPoint(i));
    for (let i = 1500; i < 1800; i += 1) {
      rows.push(pickupPoint(i, { location_id: "loc-b" }));
    }
    dbState.tables["pickup_points"] = rows;

    const points = await adminPickupPointsService.getAllPickupPoints("loc-b");
    expect(points).toHaveLength(300);
    expect(points.every((p) => p.location_id === "loc-b")).toBe(true);
  });

  it("erro na segunda pagina lanca — nenhuma lista parcial", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 1500; i += 1) rows.push(pickupPoint(i));
    dbState.tables["pickup_points"] = rows;
    dbState.failAfterQueries["pickup_points"] = 1;

    await expect(
      adminPickupPointsService.getAllPickupPoints(),
    ).rejects.toBeTruthy();
  });

  it("conjunto vazio devolve [], sem lancar", async () => {
    dbState.tables["pickup_points"] = [];
    await expect(
      adminPickupPointsService.getAllPickupPoints(),
    ).resolves.toEqual([]);
  });
});

describe("getBusinessClaims — esgotamento (onda 20)", () => {
  it("lista todas as reivindicacoes do filtro alem de 1000", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 2300; i += 1) rows.push(claim(i));
    for (let i = 2300; i < 2700; i += 1) {
      rows.push(claim(i, { status: "aprovada" }));
    }
    dbState.tables["business_claims"] = rows;

    const pendentes = await getBusinessClaims("pendente");
    expect(pendentes).toHaveLength(2300);

    const todas = await getBusinessClaims();
    expect(todas).toHaveLength(2700);

    const todos = await getBusinessClaims("todos");
    expect(todos).toHaveLength(2700);
  });

  it("erro na segunda pagina propaga — nenhuma lista parcial nem erro=vazio", async () => {
    const rows: Row[] = [];
    for (let i = 0; i < 1500; i += 1) rows.push(claim(i));
    dbState.tables["business_claims"] = rows;
    dbState.failAfterQueries["business_claims"] = 1;

    await expect(getBusinessClaims("pendente")).rejects.toBeTruthy();
  });

  it("conjunto vazio devolve []", async () => {
    dbState.tables["business_claims"] = [];
    await expect(getBusinessClaims("pendente")).resolves.toEqual([]);
  });
});

describe("AdminCommunityService.getAllProfessionals — esgotamento (onda 20)", () => {
  it("devolve todos os profissionais, nao so a primeira pagina de 20", async () => {
    proState.total = 55;

    const professionals = await adminCommunityService.getAllProfessionals();

    expect(professionals).toHaveLength(55);
    expect(professionals[0].id).toBe("pro-0");
    expect(professionals[54].id).toBe("pro-54");
  });

  it("total multiplo exato do tamanho da pagina termina e devolve tudo", async () => {
    proState.total = 40;

    const professionals = await adminCommunityService.getAllProfessionals();
    expect(professionals).toHaveLength(40);
  });

  it("erro numa pagina seguinte propaga — erro nao vira lista vazia (309A)", async () => {
    proState.total = 55;
    proState.failAtPage = 1;

    await expect(adminCommunityService.getAllProfessionals()).rejects.toThrow();
  });

  it("nenhum profissional devolve []", async () => {
    proState.total = 0;
    await expect(
      adminCommunityService.getAllProfessionals(),
    ).resolves.toEqual([]);
  });
});
