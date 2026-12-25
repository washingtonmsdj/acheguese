import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: null, error: null, count: null } as {
    data: unknown;
    error: unknown;
    count: number | null;
  },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {};
      for (const m of ["select", "gte", "lte", "eq", "not", "order", "limit", "in"]) {
        builder[m] = () => builder;
      }
      builder.then = (resolve: (v: unknown) => void) => resolve(state.result);
      return builder;
    },
  },
}));
vi.mock("@/core/location/helpers/territorialResolver", () => ({
  resolveCityToLocationIds: vi.fn(async () => null),
  resolveNeighborhoodInCity: vi.fn(async () => null),
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));

import {
  getPostsCreatedInPeriod,
  getPostsWithImages,
} from "../posts.media.queries";

const boom = new Error("db down");
const start = new Date("2026-12-01T00:00:00Z");
const end = new Date("2026-12-08T00:00:00Z");

describe("posts.media.queries fail-closed (onda315b)", () => {
  beforeEach(() => {
    state.result = { data: null, error: null, count: null };
  });

  it("getPostsCreatedInPeriod propaga erro em vez de afirmar 0", async () => {
    state.result = { data: null, error: boom, count: null };
    await expect(getPostsCreatedInPeriod(start, end)).rejects.toThrow("db down");
  });

  it("getPostsCreatedInPeriod: count ausente sem erro nao vira 0", async () => {
    state.result = { data: null, error: null, count: null };
    await expect(getPostsCreatedInPeriod(start, end)).rejects.toThrow(
      "contagem ausente",
    );
  });

  it("getPostsCreatedInPeriod devolve 0 real contado", async () => {
    state.result = { data: null, error: null, count: 0 };
    await expect(getPostsCreatedInPeriod(start, end)).resolves.toBe(0);
  });

  it("getPostsWithImages propaga erro em vez de afirmar []", async () => {
    state.result = { data: null, error: boom, count: null };
    await expect(
      getPostsWithImages({ locationId: "loc-1" }),
    ).rejects.toThrow("db down");
  });

  it("getPostsWithImages: data ausente sem erro nao vira []", async () => {
    state.result = { data: null, error: null, count: null };
    await expect(
      getPostsWithImages({ locationId: "loc-1" }),
    ).rejects.toThrow("dados ausentes");
  });

  it("getPostsWithImages devolve [] legitimo de consulta vazia", async () => {
    state.result = { data: [], error: null, count: null };
    await expect(getPostsWithImages({ locationId: "loc-1" })).resolves.toEqual(
      [],
    );
  });
});
