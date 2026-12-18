import { beforeEach, describe, expect, it, vi } from "vitest";

type Queued = { data: unknown; error: unknown } | { reject: Error };

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  gte: vi.fn(),
  lte: vi.fn(),
  order: vi.fn(),
  limit: vi.fn(),
  range: vi.fn(),
  then: vi.fn(),
  trackError: vi.fn(),
  getAccessibleProfiles: vi.fn(),
  queue: [] as Queued[],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: mocks.trackError,
}));

vi.mock("../ProfileRpcService", () => ({
  ProfileRpcService: { getAccessibleProfiles: mocks.getAccessibleProfiles },
}));

import {
  getPassengerRatings,
  getSuspendedUsers,
  resolveOwnedProfileIds,
} from "../profile.admin-user-queries";

const ratingsParams = {
  minRides: 5,
  limit: 10,
  ascending: true,
  errorLabel: "passenger ratings",
};

describe("Profile admin-user: erro de leitura nao vira vazio (onda 29)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.queue = [];
    const chain = {
      select: mocks.select,
      eq: mocks.eq,
      gte: mocks.gte,
      lte: mocks.lte,
      order: mocks.order,
      limit: mocks.limit,
      range: mocks.range,
      then: mocks.then,
    };
    mocks.from.mockReturnValue(chain);
    for (const method of [mocks.select, mocks.eq, mocks.gte, mocks.lte, mocks.order, mocks.limit, mocks.range]) {
      method.mockReturnValue(chain);
    }
    mocks.then.mockImplementation((resolve, reject) => {
      const next = mocks.queue.shift() ?? { data: [], error: null };
      return "reject" in next
        ? Promise.reject(next.reject).then(resolve, reject)
        : Promise.resolve(next).then(resolve, reject);
    });
  });

  it("getSuspendedUsers: vazio confirmado => [] e RPC nao chamada", async () => {
    mocks.queue = [{ data: [], error: null }];
    await expect(getSuspendedUsers()).resolves.toEqual([]);
    expect(mocks.getAccessibleProfiles).not.toHaveBeenCalled();
  });

  it("getSuspendedUsers: dados => mapeados intactos", async () => {
    mocks.queue = [{ data: [{ id: "p1" }], error: null }];
    mocks.getAccessibleProfiles.mockResolvedValue([{
      id: "p1", name: "Suspenso Um", avatar_url: null, verified: true,
      reputation: 42, is_active: false, is_suspended: true,
      suspended_at: null, suspension_reason: null, suspended_until: null,
    }]);
    const result = await getSuspendedUsers();
    expect(mocks.getAccessibleProfiles).toHaveBeenCalledWith({ profileIds: ["p1"] });
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("p1");
    expect(result[0].status.isSuspended).toBe(true);
  });

  it("getSuspendedUsers: erro PostgREST => rejeita + trackError 1x", async () => {
    const error = { code: "PGRST301", message: "credential unavailable" };
    mocks.queue = [{ data: null, error }];
    await expect(getSuspendedUsers()).rejects.toBe(error);
    expect(mocks.trackError).toHaveBeenCalledTimes(1);
    expect(mocks.getAccessibleProfiles).not.toHaveBeenCalled();
  });

  it("getSuspendedUsers: rejeicao de transporte => propaga", async () => {
    const failure = new Error("network timeout");
    mocks.queue = [{ reject: failure }];
    await expect(getSuspendedUsers()).rejects.toBe(failure);
  });

  it("resolveOwnedProfileIds: acerto por user_id, 2a consulta nao roda", async () => {
    mocks.queue = [{ data: [{ id: "p1" }, { id: "p2" }], error: null }];
    await expect(resolveOwnedProfileIds("u1")).resolves.toEqual(["p1", "p2"]);
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });

  it("resolveOwnedProfileIds: vazio na 1a + acerto por id", async () => {
    mocks.queue = [
      { data: [], error: null },
      { data: [{ id: "u1" }], error: null },
    ];
    await expect(resolveOwnedProfileIds("u1")).resolves.toEqual(["u1"]);
    expect(mocks.from).toHaveBeenCalledTimes(2);
  });

  it("resolveOwnedProfileIds: vazio+vazio => []", async () => {
    mocks.queue = [
      { data: [], error: null },
      { data: [], error: null },
    ];
    await expect(resolveOwnedProfileIds("u1")).resolves.toEqual([]);
  });

  it("resolveOwnedProfileIds: erro na 1a => rejeita e from chamado 1x", async () => {
    const error = { code: "42501", message: "permission denied" };
    mocks.queue = [{ data: null, error }];
    await expect(resolveOwnedProfileIds("u1")).rejects.toBe(error);
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });

  it("resolveOwnedProfileIds: vazio na 1a + erro na 2a => rejeita", async () => {
    const error = { code: "42501", message: "permission denied" };
    mocks.queue = [
      { data: [], error: null },
      { data: null, error },
    ];
    await expect(resolveOwnedProfileIds("u1")).rejects.toBe(error);
  });

  it("getPassengerRatings: dados intactos e maxRating => lte chamado", async () => {
    const rows = [{ id: "p1", passenger_rating: 2.5 }];
    mocks.queue = [{ data: rows, error: null }];
    await expect(getPassengerRatings({ ...ratingsParams, maxRating: 3 }))
      .resolves.toEqual(rows);
    expect(mocks.lte).toHaveBeenCalledWith("passenger_rating", 3);
  });

  it("getPassengerRatings: vazio confirmado => []", async () => {
    mocks.queue = [{ data: [], error: null }];
    await expect(getPassengerRatings(ratingsParams)).resolves.toEqual([]);
  });

  it("getPassengerRatings: erro PostgREST => rejeita", async () => {
    const error = { code: "PGRST301", message: "credential unavailable" };
    mocks.queue = [{ data: null, error }];
    // Onda 298: erro de ratings sai embrulhado com o rotulo da leitura.
    await expect(getPassengerRatings(ratingsParams)).rejects.toThrow(
      "Failed to load passenger ratings: credential unavailable",
    );
  });

  it("getPassengerRatings: transporte => propaga", async () => {
    const failure = new Error("network timeout");
    mocks.queue = [{ reject: failure }];
    await expect(getPassengerRatings(ratingsParams)).rejects.toBe(failure);
  });
});
