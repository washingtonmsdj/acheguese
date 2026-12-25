import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/core/location", () => ({
  LocationHierarchyReadService: { getDescendantIds: vi.fn() },
  applyTerritoryFilter: vi.fn((query: unknown) => query),
}));
vi.mock("@/core/location/utils", () => ({
  applyTerritoryFilter: vi.fn((query: unknown) => query),
}));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn() },
}));
vi.mock("@/core/contact", () => ({ EntityContactService: {} }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));

import {
  getBusinessesByIds,
  getLaunchVisibleBusinessProfileIds,
  getSimilarBusinesses,
} from "../business.queries";
import { businessMapQueryService } from "../BusinessMapQueryService";
import {
  PUBLIC_BUSINESS_ROLES,
  isPublicBusinessRole,
} from "../../constants/businessVisibility";

function createQuery(result: { data: unknown[] | null; error: Error | null }) {
  const query: Record<string, ReturnType<typeof vi.fn>> = {};
  for (const key of [
    "select",
    "in",
    "eq",
    "neq",
    "gte",
    "lte",
    "order",
    "limit",
  ]) {
    query[key] = vi.fn(() => query);
  }
  query.then = vi.fn(
    (
      resolve: (value: typeof result) => unknown,
      reject?: (error: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  );
  return query;
}

const PROFILE_ID = "00000000-0000-4000-8000-000000000001";

describe("public Business visibility authority (business_role)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("SSOT excludes brand_hub: hub de marca não é estabelecimento público", () => {
    expect([...PUBLIC_BUSINESS_ROLES]).toEqual(["standalone", "branch"]);
    expect(isPublicBusinessRole("standalone")).toBe(true);
    expect(isPublicBusinessRole("branch")).toBe(true);
    expect(isPublicBusinessRole("brand_hub")).toBe(false);
    expect(isPublicBusinessRole(null)).toBe(false);
    expect(isPublicBusinessRole(undefined)).toBe(false);
  });

  it("launch-visible gate filters role, so spatial results cannot surface brand_hub", async () => {
    const query = createQuery({ data: [{ profile_id: PROFILE_ID }], error: null });
    mocks.from.mockReturnValue(query);
    await expect(
      getLaunchVisibleBusinessProfileIds([PROFILE_ID]),
    ).resolves.toEqual(new Set([PROFILE_ID]));
    expect(query.in).toHaveBeenCalledWith("business_role", [
      "standalone",
      "branch",
    ]);
  });

  it("aggregated read by ids filters role", async () => {
    const query = createQuery({ data: [], error: null });
    mocks.from.mockReturnValue(query);
    await expect(getBusinessesByIds([PROFILE_ID])).resolves.toEqual([]);
    expect(query.in).toHaveBeenCalledWith("business_role", [
      "standalone",
      "branch",
    ]);
  });

  it("similar businesses filter role, not only status", async () => {
    const query = createQuery({ data: [], error: null });
    mocks.from.mockReturnValue(query);
    await expect(getSimilarBusinesses(PROFILE_ID, "padaria")).resolves.toEqual(
      [],
    );
    expect(query.eq).toHaveBeenCalledWith("status", "active");
    expect(query.in).toHaveBeenCalledWith("business_role", [
      "standalone",
      "branch",
    ]);
  });

  it("map bounds read filters role, so brand_hub never becomes a pin", async () => {
    const query = createQuery({ data: [], error: null });
    mocks.from.mockReturnValue(query);
    await expect(
      businessMapQueryService.getBusinessesByBounds([-38.6, -13.1, -38.4, -12.9]),
    ).resolves.toEqual({ businesses: [], truncated: false });
    expect(query.in).toHaveBeenCalledWith("business_role", [
      "standalone",
      "branch",
    ]);
  });
});
