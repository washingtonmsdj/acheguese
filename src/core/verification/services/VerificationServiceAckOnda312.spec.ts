import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  trackError: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from, rpc: mocks.rpc },
}));
vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: mocks.trackError,
}));

import { VerificationService } from "./VerificationService";

const PROFILE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_PROFILE_ID = "99999999-9999-4999-8999-999999999999";

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    profile_id: PROFILE_ID,
    verification_type: "document",
    status: "pending",
    document_url: null,
    document_type: "cnh",
    notes: null,
    review_reason: null,
    submitted_at: "2026-07-18T15:00:00Z",
    reviewed_at: null,
    reviewed_by: null,
    created_at: "2026-07-18T15:00:00Z",
    updated_at: "2026-07-18T15:00:00Z",
    ...overrides,
  };
}

function mockList(result: unknown) {
  const order = vi.fn().mockResolvedValue(result);
  const eq = vi.fn(() => ({ order }));
  const select = vi.fn(() => ({ eq }));
  mocks.from.mockReturnValue({ select });
  return { select, eq, order };
}

function mockSingle(result: unknown) {
  const maybeSingle = vi.fn().mockResolvedValue(result);
  const eqType = vi.fn(() => ({ maybeSingle }));
  const eqProfile = vi.fn(() => ({ eq: eqType }));
  const select = vi.fn(() => ({ eq: eqProfile }));
  mocks.from.mockReturnValue({ select });
  return { select, eqProfile, eqType, maybeSingle };
}

describe("VerificationService ack/target honesty (onda 312A)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists only proven rows of the commanded profile, newest first", async () => {
    mockList({
      data: [
        row(),
        row({
          id: "33333333-3333-4333-8333-333333333333",
          verification_type: "resident",
          status: "approved",
          submitted_at: "2026-07-17T15:00:00Z",
        }),
      ],
      error: null,
    });

    const result = await VerificationService.getProfileVerifications(PROFILE_ID);
    expect(result.map((v) => v.verification_type)).toEqual(["document", "resident"]);
  });

  it("proven empty list stays empty", async () => {
    mockList({ data: [], error: null });
    await expect(VerificationService.getProfileVerifications(PROFILE_ID)).resolves.toEqual([]);
  });

  it.each([
    ["null payload is not an empty list", null],
    ["row of another profile", [row({ profile_id: OTHER_PROFILE_ID })]],
    ["unknown status", [row({ status: "verified" })]],
    ["unknown type", [row({ verification_type: "passport" })]],
    ["duplicate type", [row(), row({ id: "33333333-3333-4333-8333-333333333333" })]],
    [
      "out of submitted_at order",
      [
        row({ submitted_at: "2026-07-17T15:00:00Z" }),
        row({
          id: "33333333-3333-4333-8333-333333333333",
          verification_type: "resident",
          submitted_at: "2026-07-18T15:00:00Z",
        }),
      ],
    ],
  ])("list rejects %s", async (_label, data) => {
    mockList({ data, error: null });
    await expect(VerificationService.getProfileVerifications(PROFILE_ID)).rejects.toThrow(
      "Invalid profile verification response",
    );
  });

  it("getVerification: null is proven absence, own approved row verifies", async () => {
    mockSingle({ data: null, error: null });
    await expect(VerificationService.getVerification(PROFILE_ID, "document")).resolves.toBeNull();
    await expect(VerificationService.isVerified(PROFILE_ID, "document")).resolves.toBe(false);

    mockSingle({ data: row({ status: "approved" }), error: null });
    await expect(VerificationService.isVerified(PROFILE_ID, "document")).resolves.toBe(true);
  });

  it.each([
    ["approved row of another profile", row({ profile_id: OTHER_PROFILE_ID, status: "approved" })],
    ["row of another type", row({ verification_type: "resident", status: "approved" })],
    ["garbage status", row({ status: "ok" })],
  ])("getVerification/isVerified reject %s instead of trusting it", async (_label, data) => {
    mockSingle({ data, error: null });
    await expect(VerificationService.isVerified(PROFILE_ID, "document")).rejects.toThrow(
      "Invalid profile verification response",
    );
  });

  it("create succeeds only with ack echoing commanded profile and type", async () => {
    mocks.rpc.mockResolvedValue({
      data: {
        id: "22222222-2222-4222-8222-222222222222",
        profile_id: PROFILE_ID,
        verification_type: "document",
        status: "pending",
        submitted_at: "2026-07-18T15:00:00Z",
      },
      error: null,
    });

    await expect(
      VerificationService.createVerificationRequest({
        profile_id: PROFILE_ID,
        verification_type: "document",
      }),
    ).resolves.toMatchObject({ profile_id: PROFILE_ID, status: "pending" });
  });

  it.each([
    ["empty object", {}],
    ["null", null],
    [
      "ack of another profile",
      {
        id: "22222222-2222-4222-8222-222222222222",
        profile_id: OTHER_PROFILE_ID,
        verification_type: "document",
        status: "pending",
        submitted_at: "2026-07-18T15:00:00Z",
      },
    ],
    [
      "ack of another type",
      {
        id: "22222222-2222-4222-8222-222222222222",
        profile_id: PROFILE_ID,
        verification_type: "resident",
        status: "pending",
        submitted_at: "2026-07-18T15:00:00Z",
      },
    ],
    [
      "ack with garbage status/date",
      {
        id: "22222222-2222-4222-8222-222222222222",
        profile_id: PROFILE_ID,
        verification_type: "document",
        status: "ok",
        submitted_at: "not-a-date",
      },
    ],
  ])("create rejects %s ack as success", async (_label, data) => {
    mocks.rpc.mockResolvedValue({ data, error: null });
    await expect(
      VerificationService.createVerificationRequest({
        profile_id: PROFILE_ID,
        verification_type: "document",
      }),
    ).rejects.toThrow("Invalid profile verification response");
  });

  it("invalid commanded target rejects before any read/RPC", async () => {
    await expect(VerificationService.getProfileVerifications("  ")).rejects.toThrow(
      "Invalid profile verification profile_id",
    );
    await expect(
      VerificationService.createVerificationRequest({
        profile_id: PROFILE_ID,
        // @ts-expect-error deliberate invalid type at runtime
        verification_type: "passport",
      }),
    ).rejects.toThrow("Invalid profile verification verification_type");
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
