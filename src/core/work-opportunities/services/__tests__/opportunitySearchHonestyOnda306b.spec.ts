import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: {},
}));
vi.mock("@/core/posts/services", () => ({ postService: {} }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {},
}));
vi.mock("@/core/professional/services/ProfessionalUrlService", () => ({
  ProfessionalUrlService: {},
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { workOpportunitiesService } from "../WorkOpportunitiesService";

function createQuery() {
  const query = {
    select: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    in: vi.fn(),
    eq: vi.fn(),
    ilike: vi.fn(),
    or: vi.fn(),
    then: (
      resolve: (value: { data: unknown[]; error: null }) => unknown,
      reject?: (error: unknown) => unknown,
    ) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
  };
  for (const key of [
    "select",
    "order",
    "limit",
    "in",
    "eq",
    "ilike",
    "or",
  ] as const) {
    query[key].mockReturnValue(query);
  }
  return query;
}

describe("listPublicOpportunityCards busca honesta (onda 306B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("termo sem acento casa texto acentuado via variante do SSOT", async () => {
    const query = createQuery();
    mocks.from.mockReturnValue(query);

    await workOpportunitiesService.listPublicOpportunityCards({
      search: "instalacao",
    });

    expect(query.or).toHaveBeenCalledTimes(1);
    const filter = query.or.mock.calls[0][0] as string;
    expect(filter).toContain("headline.ilike.%instalacao%");
    expect(filter).toContain("headline.ilike.%__st_l____%");
    expect(filter).toContain("description.ilike.%__st_l____%");
    expect(filter).toContain("professional_name.ilike.%__st_l____%");
  });

  it("termo impesquisavel falha fechado sem consultar (nunca lista tudo)", async () => {
    await expect(
      workOpportunitiesService.listPublicOpportunityCards({ search: "%%%" }),
    ).resolves.toEqual([]);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("territorio/disponibilidade impesquisaveis falham fechado sem consultar", async () => {
    await expect(
      workOpportunitiesService.listPublicOpportunityCards({
        territory: "%%%",
      }),
    ).resolves.toEqual([]);
    await expect(
      workOpportunitiesService.listPublicOpportunityCards({
        availability: "%%%",
      }),
    ).resolves.toEqual([]);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("territorio sem acento usa padrao insensivel a acento", async () => {
    const query = createQuery();
    mocks.from.mockReturnValue(query);

    await workOpportunitiesService.listPublicOpportunityCards({
      territory: "sao paulo",
    });

    expect(query.ilike).toHaveBeenCalledWith(
      "territory_name",
      "%s__ p__l_%",
    );
  });

  it("sem termo mantem listagem sem filtro de texto", async () => {
    const query = createQuery();
    mocks.from.mockReturnValue(query);

    await workOpportunitiesService.listPublicOpportunityCards({});

    expect(mocks.from).toHaveBeenCalledWith("public_work_opportunity_search");
    expect(query.or).not.toHaveBeenCalled();
    expect(query.ilike).not.toHaveBeenCalled();
  });

  it("termo so de espacos e listagem, nao busca vazia", async () => {
    const query = createQuery();
    mocks.from.mockReturnValue(query);

    await workOpportunitiesService.listPublicOpportunityCards({
      search: "   ",
    });

    expect(mocks.from).toHaveBeenCalledTimes(1);
    expect(query.or).not.toHaveBeenCalled();
  });
});
