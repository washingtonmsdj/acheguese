import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke, resolveErrorMessage } = vi.hoisted(() => ({
  invoke: vi.fn(),
  resolveErrorMessage: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    functions: { invoke },
  },
  resolveSupabaseFunctionErrorMessage: resolveErrorMessage,
}));

import { VerificationAdminService } from "./VerificationAdminService";

describe("VerificationAdminService", () => {
  beforeEach(() => {
    invoke.mockReset();
    resolveErrorMessage.mockReset();
    resolveErrorMessage.mockResolvedValue(null);
  });

  it("returns a validated verification list", async () => {
    invoke.mockResolvedValue({ data: { items: [], total: 0 }, error: null });

    await expect(VerificationAdminService.list("pending")).resolves.toEqual({
      items: [],
      total: 0,
    });
  });

  it("rejects a malformed list instead of presenting it as empty", async () => {
    invoke.mockResolvedValue({ data: { total: 0 }, error: null });

    await expect(VerificationAdminService.list("pending")).rejects.toThrow(
      "Invalid profile verification list response",
    );
  });

  it("returns validated verification counters", async () => {
    invoke.mockResolvedValue({
      data: { pending: 2, approved: 3, rejected: 1, revoked: 0, total: 6 },
      error: null,
    });

    await expect(VerificationAdminService.getStats()).resolves.toEqual({
      pending: 2,
      approved: 3,
      rejected: 1,
      revoked: 0,
      total: 6,
    });
  });

  it("rejects incomplete stats instead of fabricating zero counts", async () => {
    invoke.mockResolvedValue({ data: { pending: 2 }, error: null });

    await expect(VerificationAdminService.getStats()).rejects.toThrow(
      "Invalid profile verification stats response",
    );
  });

  it("preserves safe structured Edge errors", async () => {
    const httpError = { message: "Edge Function returned a non-2xx status code" };
    invoke.mockResolvedValue({ data: null, error: httpError });
    resolveErrorMessage.mockResolvedValue("Forbidden: Admin access required");

    await expect(VerificationAdminService.getStats()).rejects.toThrow(
      "Forbidden: Admin access required",
    );
    expect(resolveErrorMessage).toHaveBeenCalledWith(httpError);
  });

  it("requires the review command response contract", async () => {
    invoke.mockResolvedValue({ data: {}, error: null });

    await expect(
      VerificationAdminService.review(
        "11111111-1111-4111-8111-111111111111",
        "approve",
      ),
    ).rejects.toThrow("Invalid profile verification review response");
  });

  // Onda 288A: as RPCs review_profile_verification /
  // set_profile_verification_badge sempre devolvem o objeto da linha
  // ({id, profile_id, status}). Aceitar `verification: null`/`{}` como
  // sucesso era mutação sem linha: a UI toastava aprovado e fechava o
  // dialog sem nenhuma verificação ter mudado.
  it("rejects a null verification ack instead of reporting false success", async () => {
    invoke.mockResolvedValue({ data: { verification: null }, error: null });

    await expect(
      VerificationAdminService.verifyProfile(
        "11111111-1111-4111-8111-111111111111",
      ),
    ).rejects.toThrow("Invalid profile verification command response");
    await expect(
      VerificationAdminService.review(
        "11111111-1111-4111-8111-111111111111",
        "approve",
      ),
    ).rejects.toThrow("Invalid profile verification review response");
  });

  it("rejects an empty verification ack on review", async () => {
    invoke.mockResolvedValue({ data: { verification: {} }, error: null });

    await expect(
      VerificationAdminService.review(
        "22222222-2222-4222-8222-222222222222",
        "approve",
      ),
    ).rejects.toThrow("Invalid profile verification review response");
  });

  it("rejects a review ack for a different verification or status", async () => {
    invoke.mockResolvedValue({
      data: {
        verification: {
          id: "33333333-3333-4333-8333-333333333333",
          profile_id: "11111111-1111-4111-8111-111111111111",
          status: "approved",
        },
      },
      error: null,
    });
    await expect(
      VerificationAdminService.review(
        "22222222-2222-4222-8222-222222222222",
        "approve",
      ),
    ).rejects.toThrow("Invalid profile verification review response");

    invoke.mockResolvedValue({
      data: {
        verification: {
          id: "22222222-2222-4222-8222-222222222222",
          profile_id: "11111111-1111-4111-8111-111111111111",
          status: "pending",
        },
      },
      error: null,
    });
    await expect(
      VerificationAdminService.review(
        "22222222-2222-4222-8222-222222222222",
        "approve",
      ),
    ).rejects.toThrow("Invalid profile verification review response");
  });

  it("accepts a review ack matching the verification and decision status", async () => {
    invoke.mockResolvedValue({
      data: {
        verification: {
          id: "22222222-2222-4222-8222-222222222222",
          profile_id: "11111111-1111-4111-8111-111111111111",
          status: "rejected",
        },
      },
      error: null,
    });

    await expect(
      VerificationAdminService.review(
        "22222222-2222-4222-8222-222222222222",
        "reject",
        "Documento nao corresponde ao perfil",
      ),
    ).resolves.toBeUndefined();
  });

  it("rejects a verify ack for a different profile and accepts the matching one", async () => {
    invoke.mockResolvedValue({
      data: {
        verification: {
          id: "22222222-2222-4222-8222-222222222222",
          profile_id: "33333333-3333-4333-8333-333333333333",
          status: "approved",
        },
      },
      error: null,
    });
    await expect(
      VerificationAdminService.verifyProfile(
        "11111111-1111-4111-8111-111111111111",
      ),
    ).rejects.toThrow("Invalid profile verification command response");

    invoke.mockResolvedValue({
      data: {
        verification: {
          id: "22222222-2222-4222-8222-222222222222",
          profile_id: "11111111-1111-4111-8111-111111111111",
          status: "approved",
        },
      },
      error: null,
    });
    await expect(
      VerificationAdminService.verifyProfile(
        "11111111-1111-4111-8111-111111111111",
      ),
    ).resolves.toBeUndefined();
  });

  it("rejects list items from another status or without identity (onda 302A)", async () => {
    invoke.mockResolvedValue({
      data: {
        items: [
          {
            id: "v1",
            profile_id: "p1",
            status: "approved",
            display_name: "Alguem",
          },
        ],
        total: 1,
      },
      error: null,
    });
    await expect(VerificationAdminService.list("pending")).rejects.toThrow(
      "Invalid profile verification list response",
    );
  });

  it("rejects a truncated page whose total does not close (onda 302A)", async () => {
    invoke.mockResolvedValue({ data: { items: [], total: 5 }, error: null });
    await expect(VerificationAdminService.list("pending")).rejects.toThrow(
      "Invalid profile verification list response",
    );
  });

  it("rejects stats whose total diverges from the counters (onda 302A)", async () => {
    invoke.mockResolvedValue({
      data: { pending: 2, approved: 3, rejected: 1, revoked: 0, total: 99 },
      error: null,
    });
    await expect(VerificationAdminService.getStats()).rejects.toThrow(
      "Invalid profile verification stats response",
    );
  });
});
