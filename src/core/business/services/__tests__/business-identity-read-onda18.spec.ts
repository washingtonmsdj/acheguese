import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));

import {
  getBusinessFavoritesCountByDataId,
  getBusinessJobPostingStateByProfileId,
  resolveBusinessDataIdFromProfileId,
  resolveBusinessProfileIdsFromDataIds,
} from "../businessIdentity.read";

const PROFILE_ID = "11111111-1111-4111-8111-111111111111";
const PROFILE_ID_2 = "22222222-2222-4222-8222-222222222222";
const DATA_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const DATA_ID_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function createQuery(result: { data: unknown; error: Error | null }) {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    in: vi.fn(),
    maybeSingle: vi.fn(),
    then: (
      resolve: (value: typeof result) => unknown,
      reject?: (error: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.in.mockReturnValue(query);
  query.maybeSingle.mockResolvedValue(result);
  return query;
}

beforeEach(() => {
  mocks.from.mockReset();
});

describe("businessIdentity.read (onda 18, bypasses classe B)", () => {
  it("resolve profile_id -> business_data.id sem filtro de papel/status", async () => {
    const query = createQuery({ data: { id: DATA_ID }, error: null });
    mocks.from.mockReturnValue(query);

    await expect(resolveBusinessDataIdFromProfileId(PROFILE_ID)).resolves.toBe(
      DATA_ID,
    );
    expect(mocks.from).toHaveBeenCalledWith("business_data");
    expect(query.select).toHaveBeenCalledWith("id");
    expect(query.eq).toHaveBeenCalledTimes(1);
    expect(query.eq).toHaveBeenCalledWith("profile_id", PROFILE_ID);
  });

  it("ausencia confirmada e null; erro propaga (erro != ausente)", async () => {
    mocks.from.mockReturnValue(createQuery({ data: null, error: null }));
    await expect(
      resolveBusinessDataIdFromProfileId(PROFILE_ID),
    ).resolves.toBeNull();

    const failure = new Error("outage");
    mocks.from.mockReturnValue(createQuery({ data: null, error: failure }));
    await expect(
      resolveBusinessDataIdFromProfileId(PROFILE_ID),
    ).rejects.toBe(failure);
  });

  it("lote inverso preserva ordem/duplicatas e descarta invalido/ausente", async () => {
    const query = createQuery({
      data: [
        { id: DATA_ID_2, profile_id: PROFILE_ID_2 },
        { id: DATA_ID, profile_id: PROFILE_ID },
        { id: "lixo", profile_id: PROFILE_ID },
      ],
      error: null,
    });
    mocks.from.mockReturnValue(query);

    await expect(
      resolveBusinessProfileIdsFromDataIds([
        DATA_ID,
        "nao-uuid",
        DATA_ID_2,
        DATA_ID,
        "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      ]),
    ).resolves.toEqual([PROFILE_ID, PROFILE_ID_2, PROFILE_ID]);
    expect(query.in).toHaveBeenCalledWith("id", [
      DATA_ID,
      DATA_ID_2,
      DATA_ID,
      "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    ]);

    const failure = new Error("outage");
    mocks.from.mockReturnValue(createQuery({ data: null, error: failure }));
    await expect(
      resolveBusinessProfileIdsFromDataIds([DATA_ID]),
    ).rejects.toBe(failure);
  });

  it("favorites_count: valor, ausencia 0, erro propaga", async () => {
    mocks.from.mockReturnValue(
      createQuery({ data: { favorites_count: 7 }, error: null }),
    );
    await expect(getBusinessFavoritesCountByDataId(DATA_ID)).resolves.toBe(7);

    mocks.from.mockReturnValue(createQuery({ data: null, error: null }));
    await expect(getBusinessFavoritesCountByDataId(DATA_ID)).resolves.toBe(0);

    const failure = new Error("outage");
    mocks.from.mockReturnValue(createQuery({ data: null, error: failure }));
    await expect(getBusinessFavoritesCountByDataId(DATA_ID)).rejects.toBe(
      failure,
    );
  });

  it("estado p/ vagas: mapeia tipado, ausencia null, erro propaga", async () => {
    const query = createQuery({
      data: {
        id: DATA_ID,
        business_name: "Loja",
        status: "active",
        can_post_vagas: false,
      },
      error: null,
    });
    mocks.from.mockReturnValue(query);

    await expect(
      getBusinessJobPostingStateByProfileId(PROFILE_ID),
    ).resolves.toEqual({
      businessDataId: DATA_ID,
      businessName: "Loja",
      status: "active",
      canPostVagas: false,
    });
    expect(query.select).toHaveBeenCalledWith(
      "id, business_name, status, can_post_vagas",
    );
    expect(query.eq).toHaveBeenCalledTimes(1);
    expect(query.eq).toHaveBeenCalledWith("profile_id", PROFILE_ID);

    mocks.from.mockReturnValue(createQuery({ data: null, error: null }));
    await expect(
      getBusinessJobPostingStateByProfileId(PROFILE_ID),
    ).resolves.toBeNull();

    const failure = new Error("outage");
    mocks.from.mockReturnValue(createQuery({ data: null, error: failure }));
    await expect(
      getBusinessJobPostingStateByProfileId(PROFILE_ID),
    ).rejects.toBe(failure);
  });

  it("id invalido nao consulta (null/[]/0 preservados)", async () => {
    await expect(resolveBusinessDataIdFromProfileId("x")).resolves.toBeNull();
    await expect(resolveBusinessProfileIdsFromDataIds(["x"])).resolves.toEqual(
      [],
    );
    await expect(getBusinessFavoritesCountByDataId("x")).resolves.toBe(0);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
