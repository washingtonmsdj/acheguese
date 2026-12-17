import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/core/location", () => ({
  LocationHierarchyReadService: { getDescendantIds: vi.fn() },
}));
vi.mock("@/core/location/utils", () => ({
  applyTerritoryFilter: vi.fn(),
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/core/contact", () => ({
  EntityContactService: {},
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

import {
  getGallery,
  getLaunchVisibleBusinessProfileIds,
  getServices,
  getSimilarBusinesses,
  searchBusinessesByName,
} from "../business.queries";

const PROFILE_ID = "00000000-0000-4000-8000-000000000001";
const DATA_ID = "00000000-0000-4000-8000-000000000002";

function createQuery(result: { data: unknown; error: Error | null }) {
  const query = {
    select: vi.fn(),
    in: vi.fn(),
    eq: vi.fn(),
    neq: vi.fn(),
    ilike: vi.fn(),
    or: vi.fn(),
    order: vi.fn(),
    range: vi.fn(),
    limit: vi.fn(),
    maybeSingle: vi.fn(),
    then: (
      resolve: (value: typeof result) => unknown,
      reject?: (error: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  for (const key of [
    "select",
    "in",
    "eq",
    "neq",
    "ilike",
    "or",
    "order",
    "range",
    "limit",
  ] as const) {
    query[key].mockReturnValue(query);
  }
  return query;
}

const empty = () => createQuery({ data: [], error: null });
const failing = (error: Error) => createQuery({ data: null, error });

// Contrato Business (src/modules/business/README.md): "Falha na consulta
// nao equivale a dado ausente". As leituras legadas devolviam [] em erro,
// transformando outage (#305) em "nenhuma empresa". Vazio genuino e
// entrada invalida/curta continuam [].
describe("legacy Business read failures (erro != vazio)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("searchBusinessesByName propagates errors, keeps genuine empty and short query", async () => {
    const outage = new Error("search unavailable");
    mocks.from.mockReturnValueOnce(failing(outage));
    await expect(searchBusinessesByName("padaria")).rejects.toBe(outage);

    mocks.from.mockReturnValueOnce(empty());
    await expect(searchBusinessesByName("padaria")).resolves.toEqual([]);

    await expect(searchBusinessesByName("p")).resolves.toEqual([]);
  });

  it("getServices propagates errors, keeps genuine empty", async () => {
    const outage = new Error("services unavailable");
    mocks.from.mockReturnValueOnce(failing(outage));
    await expect(getServices(PROFILE_ID)).rejects.toBe(outage);

    mocks.from.mockReturnValueOnce(empty());
    await expect(getServices(PROFILE_ID)).resolves.toEqual([]);
  });

  it("getSimilarBusinesses propagates errors, keeps genuine empty", async () => {
    const outage = new Error("similar unavailable");
    mocks.from.mockReturnValueOnce(failing(outage));
    await expect(getSimilarBusinesses(PROFILE_ID, "padaria")).rejects.toBe(outage);

    mocks.from.mockReturnValueOnce(empty());
    await expect(getSimilarBusinesses(PROFILE_ID, "padaria")).resolves.toEqual([]);
  });

  it("getGallery propagates direct and fallback errors, keeps genuine empty", async () => {
    const outage = new Error("gallery unavailable");
    mocks.from.mockReturnValueOnce(failing(outage));
    await expect(getGallery(PROFILE_ID)).rejects.toBe(outage);

    // Direto vazio + sem business_data correspondente: vazio genuino.
    mocks.from.mockReturnValueOnce(empty()).mockReturnValueOnce(empty());
    await expect(getGallery(PROFILE_ID)).resolves.toEqual([]);

    // Direto vazio, fallback resolve outro id, fallback falha: erro, nao [].
    mocks.from
      .mockReturnValueOnce(empty())
      .mockReturnValueOnce(createQuery({ data: [{ id: DATA_ID }], error: null }))
      .mockReturnValueOnce(failing(outage));
    await expect(getGallery(PROFILE_ID)).rejects.toBe(outage);
  });

  it("propagates transport exceptions raised before the read", async () => {
    const outage = new Error("network down");
    mocks.from.mockImplementation(() => {
      throw outage;
    });
    await expect(searchBusinessesByName("padaria")).rejects.toBe(outage);
    await expect(getGallery(PROFILE_ID)).rejects.toBe(outage);
    await expect(
      getLaunchVisibleBusinessProfileIds([PROFILE_ID]),
    ).rejects.toBe(outage);
  });

  // Launch-visible: fail-closed de visibilidade sem mascarar a falha.
  // Erro rejeita (nenhum candidato exibido); so ausencia genuina e Set vazio.
  it("getLaunchVisibleBusinessProfileIds propagates errors, keeps genuine empty and visible ids", async () => {
    const outage = new Error("launch-visible lookup unavailable");
    mocks.from.mockReturnValueOnce(failing(outage));
    await expect(
      getLaunchVisibleBusinessProfileIds([PROFILE_ID]),
    ).rejects.toBe(outage);

    mocks.from.mockReturnValueOnce(empty());
    await expect(
      getLaunchVisibleBusinessProfileIds([PROFILE_ID]),
    ).resolves.toEqual(new Set());

    mocks.from.mockReturnValueOnce(
      createQuery({ data: [{ profile_id: PROFILE_ID }], error: null }),
    );
    await expect(
      getLaunchVisibleBusinessProfileIds([PROFILE_ID, PROFILE_ID, ""]),
    ).resolves.toEqual(new Set([PROFILE_ID]));

    // Sem candidatos nao consulta: Set vazio genuino.
    await expect(getLaunchVisibleBusinessProfileIds([])).resolves.toEqual(
      new Set(),
    );
  });
});
