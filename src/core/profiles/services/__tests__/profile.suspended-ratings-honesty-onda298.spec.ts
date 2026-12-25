import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  suspendedIds: [] as string[],
  suspendedError: null as { message: string } | null,
  ratings: [] as unknown[],
  ratingsError: null as { message: string } | null,
  rangeCalls: [] as Array<[number, number]>,
  brokerChunks: [] as string[][],
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.gte = () => chain;
      chain.lte = () => chain;
      chain.order = () => chain;
      chain.limit = () => chain;
      chain.range = async (from: number, to: number) => {
        mocks.rangeCalls.push([from, to]);
        if (mocks.suspendedError) {
          return { data: null, error: mocks.suspendedError };
        }
        return {
          data: mocks.suspendedIds
            .slice(from, to + 1)
            .map((id) => ({ id })),
          error: null,
        };
      };
      chain.then = (
        resolve: (value: unknown) => unknown,
        reject: (reason: unknown) => unknown,
      ) =>
        Promise.resolve(
          mocks.ratingsError
            ? { data: null, error: mocks.ratingsError }
            : { data: mocks.ratings, error: null },
        ).then(resolve, reject);
      return chain;
    },
  },
}));

vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

vi.mock("../ProfileRpcService", () => ({
  ProfileRpcService: {
    getAccessibleProfiles: vi.fn(async ({ profileIds }: { profileIds: string[] }) => {
      mocks.brokerChunks.push(profileIds);
      return profileIds.map((id) => ({
        id,
        name: `User ${id}`,
        avatar_url: null,
        verified: false,
        reputation: 0,
        is_active: true,
        is_suspended: true,
        suspended_at: null,
        suspension_reason: "spam",
        suspended_until: null,
      }));
    }),
  },
}));

import {
  getPassengerRatings,
  getSuspendedUsers,
} from "../profile.admin-user-queries";

describe("onda298a suspensos/ratings: erro nao e vazio, sem teto silencioso", () => {
  beforeEach(() => {
    mocks.suspendedIds = [];
    mocks.suspendedError = null;
    mocks.ratings = [];
    mocks.ratingsError = null;
    mocks.rangeCalls = [];
    mocks.brokerChunks = [];
  });

  it("falha ao ler suspensos lanca em vez de devolver []", async () => {
    mocks.suspendedError = { message: "permission denied" };
    await expect(getSuspendedUsers()).rejects.toThrow(/permission denied/);
  });

  it("vazio comprovado continua [] sem chamar o broker", async () => {
    await expect(getSuspendedUsers()).resolves.toEqual([]);
    expect(mocks.brokerChunks).toEqual([]);
  });

  it("le alem do antigo teto de 100 e da pagina de 1000, broker em lotes <=100", async () => {
    mocks.suspendedIds = Array.from({ length: 2500 }, (_, i) => `p-${i}`);
    const users = await getSuspendedUsers();
    expect(users).toHaveLength(2500);
    expect(mocks.rangeCalls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
    expect(mocks.brokerChunks).toHaveLength(25);
    expect(Math.max(...mocks.brokerChunks.map((c) => c.length))).toBe(100);
    expect(users[2499].id).toBe("p-2499");
  });

  it("falha de ratings lanca em vez de ranking vazio", async () => {
    mocks.ratingsError = { message: "rls blocked" };
    await expect(
      getPassengerRatings({
        minRides: 5,
        limit: 20,
        ascending: true,
        maxRating: 3,
        errorLabel: "low rated users",
      }),
    ).rejects.toThrow(/low rated users: rls blocked/);
  });

  it("ratings vazio comprovado continua []", async () => {
    await expect(
      getPassengerRatings({
        minRides: 1,
        limit: 10,
        ascending: false,
        errorLabel: "top passengers",
      }),
    ).resolves.toEqual([]);
  });
});
