import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 6b: o grafico de atividade do dashboard mentia.
// AdminStatsService.getActivity buscava so os 10 itens mais recentes
// de cada dominio (getRecent*(10), sem filtro de data), entao cada
// serie somava no maximo 10 no periodo inteiro; os baldes iam de
// hoje-days ate hoje-1, entao o dia atual nunca aparecia; e a chave
// do balde era a data UTC, nao o dia local. A correcao: cada dominio
// expoe get*CreatedAtInPeriod(inicio, fim) devolvendo os created_at
// da janela [inicio, fim), e o getActivity monta exatamente `days`
// baldes de dia local terminando hoje.
//
// Os mocks abaixo emulam as duas geracoes de fonte: os getRecent*
// honram o limite (slice) como o servico real, e os
// get*CreatedAtInPeriod filtram pela janela recebida, como o SQL
// (gte/lt) faz. Contra a implementacao antiga, as assercoes de
// contagem total, de hoje e de janela falham; contra a nova, passam.

// Os baldes sao de dia local; a prova roda em America/Sao_Paulo
// (UTC-3) pra chave UTC e chave local divergirem de verdade.
const previousTz = process.env.TZ;
process.env.TZ = "America/Sao_Paulo";

afterAll(() => {
  if (previousTz === undefined) {
    delete process.env.TZ;
  } else {
    process.env.TZ = previousTz;
  }
});

const localKey = (daysAgo: number): string => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
};

const fixtures = vi.hoisted(() => {
  // O bloco hoisted roda antes das demais linhas do modulo, entao o
  // TZ precisa ser trocado aqui dentro pra fixture ja nascer em dia
  // local de America/Sao_Paulo.
  process.env.TZ = "America/Sao_Paulo";

  const atLocal = (daysAgo: number, hour = 12, minute = 0): string => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  };

  const inWindow = (items: string[]) => async (start: Date, end: Date) =>
    items.filter((iso) => {
      const t = new Date(iso).getTime();
      return t >= start.getTime() && t < end.getTime();
    });

  const recentRows = (items: string[]) => async (limit = 10) =>
    items.slice(0, limit).map((created_at) => ({ created_at }));

  // Posts, do mais recente pro mais antigo (ordem do getRecentPosts):
  // 1 hoje as 23:30 locais (ja e o dia seguinte em UTC), 15 hoje ao
  // meio-dia, 10 ontem, 3 ha 3 dias, 1 no primeiro dia da janela as
  // 00:15, 1 na vespera da janela as 23:45 (fora), 1 ha 10 dias
  // (fora). Na janela de 7 dias: 30 itens; hoje: 16; 1o balde: 1.
  const postItems = [
    atLocal(0, 23, 30),
    ...Array.from({ length: 15 }, () => atLocal(0)),
    ...Array.from({ length: 10 }, () => atLocal(1)),
    ...Array.from({ length: 3 }, () => atLocal(3)),
    atLocal(6, 0, 15),
    atLocal(7, 23, 45),
    atLocal(10),
  ];

  const profileItems = [atLocal(0), atLocal(0), atLocal(1)];
  const businessItems = [atLocal(2), atLocal(2), atLocal(2), atLocal(2)];
  const eventItems = [atLocal(0)];
  const classifiedItems: string[] = [];

  return {
    postItems,
    profileItems,
    businessItems,
    eventItems,
    classifiedItems,
    inWindow,
    recentRows,
    postsCreatedAt: vi.fn(inWindow(postItems)),
    profilesCreatedAt: vi.fn(inWindow(profileItems)),
    businessesCreatedAt: vi.fn(inWindow(businessItems)),
    eventsCreatedAt: vi.fn(inWindow(eventItems)),
    classifiedsCreatedAt: vi.fn(inWindow(classifiedItems)),
  };
});

vi.mock("@/core/posts/services/PostService", () => ({
  postService: {
    getRecentPosts: vi.fn(fixtures.recentRows(fixtures.postItems)),
    getPostsCreatedAtInPeriod: (start: Date, end: Date) =>
      fixtures.postsCreatedAt(start, end),
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {
    getRecentProfiles: vi.fn(fixtures.recentRows(fixtures.profileItems)),
    getProfilesCreatedAtInPeriod: (start: Date, end: Date) =>
      fixtures.profilesCreatedAt(start, end),
  },
}));

vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: {
    getRecentBusinesses: vi.fn(fixtures.recentRows(fixtures.businessItems)),
    getBusinessesCreatedAtInPeriod: (start: Date, end: Date) =>
      fixtures.businessesCreatedAt(start, end),
  },
}));

vi.mock("@/core/admin/services/AdminEventsRuntimeService", () => ({
  adminEventsRuntimeService: {
    getRecentEvents: vi.fn(fixtures.recentRows(fixtures.eventItems)),
    getEventsCreatedAtInPeriod: (start: Date, end: Date) =>
      fixtures.eventsCreatedAt(start, end),
  },
}));

vi.mock("@/core/admin/services/AdminClassifiedsService", () => ({
  adminClassifiedsService: {
    getRecentClassifieds: vi.fn(fixtures.recentRows(fixtures.classifiedItems)),
    getClassifiedsCreatedAtInPeriod: (start: Date, end: Date) =>
      fixtures.classifiedsCreatedAt(start, end),
  },
}));

vi.mock("@/core/professional/services/ProfessionalService", () => ({
  ProfessionalService: {},
}));

vi.mock("@/core/comments/services/CommentService", () => ({
  CommentService: {},
}));

vi.mock("@/core/admin/services/AdminMobilityService", () => ({
  adminMobilityService: {},
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
  },
}));

import { adminStatsService, type ActivityData } from "../AdminStatsService";

const sum = (
  rows: ActivityData[],
  field: Exclude<keyof ActivityData, "date">,
) => rows.reduce((acc, row) => acc + row[field], 0);

describe("AdminStatsService.getActivity (onda 6b)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("conta todos os itens do periodo, nao so os 10 mais recentes", async () => {
    const rows = await adminStatsService.getActivity(7);

    expect(sum(rows, "posts")).toBe(30);
  });

  it("item de hoje conta no balde de hoje, que e o ultimo da janela", async () => {
    const rows = await adminStatsService.getActivity(7);
    const today = rows[rows.length - 1];

    expect(today.date).toBe(localKey(0));
    expect(today.posts).toBe(16);
    expect(today.users).toBe(2);
    expect(today.eventos).toBe(1);
  });

  it("item fora da janela nao conta", async () => {
    const rows = await adminStatsService.getActivity(7);

    // A fixture tem 32 posts; 2 estao fora da janela de 7 dias.
    expect(sum(rows, "posts")).toBe(30);
    expect(rows[0].posts).toBe(1);
  });

  it("a janela tem exatamente `days` baldes, do primeiro dia ate hoje", async () => {
    const rows = await adminStatsService.getActivity(7);

    expect(rows).toHaveLength(7);
    expect(rows[0].date).toBe(localKey(6));
    expect(rows[6].date).toBe(localKey(0));
  });

  it("as series sao independentes entre si", async () => {
    const rows = await adminStatsService.getActivity(7);

    expect(sum(rows, "users")).toBe(3);
    expect(sum(rows, "businesses")).toBe(4);
    expect(rows[4].businesses).toBe(4);
    expect(sum(rows, "eventos")).toBe(1);
    expect(sum(rows, "classificados")).toBe(0);
  });

  it("o balde e o dia local, nao o dia UTC", async () => {
    const rows = await adminStatsService.getActivity(7);
    const today = rows[rows.length - 1];

    // O post de hoje as 23:30 locais (02:30 UTC do dia seguinte)
    // entra no balde de hoje: 15 do meio-dia + ele = 16.
    expect(today.posts).toBe(16);
  });

  it("pede a janela [primeiro dia 00:00 local, amanha 00:00 local) a cada dominio", async () => {
    await adminStatsService.getActivity(7);

    for (const spy of [
      fixtures.postsCreatedAt,
      fixtures.profilesCreatedAt,
      fixtures.businessesCreatedAt,
      fixtures.eventsCreatedAt,
      fixtures.classifiedsCreatedAt,
    ]) {
      expect(spy).toHaveBeenCalledTimes(1);
      const [start, end] = spy.mock.calls[0] as unknown as [Date, Date];
      const expectedStart = new Date();
      expectedStart.setDate(expectedStart.getDate() - 6);
      expectedStart.setHours(0, 0, 0, 0);
      expect(start.getTime()).toBe(expectedStart.getTime());
      expect(end.getTime() - start.getTime()).toBe(7 * 24 * 60 * 60 * 1000);
    }
  });
});
