import { beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.hoisted(() => vi.fn());

vi.mock(
  "@/core/infrastructure/edge-functions/edgeFunctionBroker",
  () => ({ invokeSupabaseBroker: invokeMock }),
);

import { BusinessReviewService } from "../BusinessReviewService";

const createInput = {
  reviewed_profile_id: "biz-1",
  reviewer_profile_id: "user-1",
  rating: 5,
  comment: "  Otimo atendimento  ",
};

describe("BusinessReviewService contract (onda312a)", () => {
  beforeEach(() => {
    invokeMock.mockReset();
  });

  it("rejects out-of-range rating before calling the broker", async () => {
    await expect(
      BusinessReviewService.createReview({ ...createInput, rating: 6 }),
    ).rejects.toThrow(/nota/i);
    await expect(
      BusinessReviewService.createReview({ ...createInput, rating: 3.5 }),
    ).rejects.toThrow(/nota/i);
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("rejects overlong comment before calling the broker", async () => {
    await expect(
      BusinessReviewService.createReview({
        ...createInput,
        comment: "a".repeat(1001),
      }),
    ).rejects.toThrow(/comentario/i);
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("sends trimmed comment and returns the acked id", async () => {
    invokeMock.mockResolvedValue({ id: "rev-1", review: { id: "rev-1" } });
    await expect(
      BusinessReviewService.createReview(createInput),
    ).resolves.toEqual({ id: "rev-1" });
    expect(invokeMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "createReview",
        params: expect.objectContaining({ comment: "Otimo atendimento" }),
      }),
    );
  });

  it("does not report success when create ack has no id", async () => {
    invokeMock.mockResolvedValue({});
    await expect(
      BusinessReviewService.createReview(createInput),
    ).rejects.toThrow(/confirm/i);
    invokeMock.mockResolvedValue(null);
    await expect(
      BusinessReviewService.createReview(createInput),
    ).rejects.toThrow(/confirm/i);
  });

  it("update requires ack for the same review", async () => {
    invokeMock.mockResolvedValue({ review: { id: "other" } });
    await expect(
      BusinessReviewService.updateReview("rev-1", { rating: 4 }),
    ).rejects.toThrow(/confirm/i);
    invokeMock.mockResolvedValue({ review: { id: "rev-1" } });
    await expect(
      BusinessReviewService.updateReview("rev-1", { rating: 4 }),
    ).resolves.toBeUndefined();
  });

  it("update rejects invalid rating before calling the broker", async () => {
    await expect(
      BusinessReviewService.updateReview("rev-1", { rating: 0 }),
    ).rejects.toThrow(/nota/i);
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("blank business response is rejected before the broker", async () => {
    await expect(
      BusinessReviewService.addBusinessResponse("rev-1", {
        business_response: "   ",
      }),
    ).rejects.toThrow(/resposta/i);
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("business response is trimmed and ack must match the review", async () => {
    invokeMock.mockResolvedValue({ review: { id: "rev-1" } });
    await BusinessReviewService.addBusinessResponse("rev-1", {
      business_response: "  Obrigado!  ",
    });
    expect(invokeMock).toHaveBeenCalledWith(
      expect.objectContaining({
        params: expect.objectContaining({ businessResponse: "Obrigado!" }),
      }),
    );
    invokeMock.mockResolvedValue({});
    await expect(
      BusinessReviewService.addBusinessResponse("rev-1", {
        business_response: "Obrigado!",
      }),
    ).rejects.toThrow(/confirm/i);
  });

  it("canUserReviewBusiness fails closed on malformed ack instead of lying", async () => {
    invokeMock.mockResolvedValue(null);
    await expect(
      BusinessReviewService.canUserReviewBusiness("biz-1", "user-1"),
    ).rejects.toThrow(/confirm/i);
    invokeMock.mockResolvedValue({ canReview: false });
    await expect(
      BusinessReviewService.canUserReviewBusiness("biz-1", "user-1"),
    ).resolves.toBe(false);
  });
});
