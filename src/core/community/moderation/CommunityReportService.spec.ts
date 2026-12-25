import { beforeEach, describe, expect, it, vi } from "vitest";

const { insert, selectChain, selectResult } = vi.hoisted(() => {
  const calls: Array<[string, ...unknown[]]> = [];
  const selectResult: { current: unknown } = {
    current: { data: [], error: null, count: 0 },
  };
  const chain: Record<string, unknown> = { calls };
  for (const name of ["in", "order", "range"]) {
    chain[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return chain;
    };
  }
  chain.then = (
    onFulfilled: (value: unknown) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) => Promise.resolve(selectResult.current).then(onFulfilled, onRejected);
  return {
    insert: vi.fn(),
    selectChain: chain as { calls: Array<[string, ...unknown[]]> },
    selectResult,
  };
});

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: vi.fn(() => ({ insert, select: () => selectChain })),
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn() },
}));

import {
  COMMUNITY_REPORT_RECORD_ONLY_TARGET_TYPES,
  COMMUNITY_REPORT_REVIEWABLE_TARGET_TYPES,
  COMMUNITY_REPORT_TARGET_TYPES,
  communityReportDestination,
  communityReportService,
} from "@/core/moderation/services/CommunityReportService";

const validInput = {
  targetType: "post" as const,
  targetId: "00000000-0000-4000-8000-000000000111",
  reason: "spam" as const,
  details: "Repeated promotion",
};

describe("CommunityReportService", () => {
  beforeEach(() => {
    insert.mockReset();
    selectChain.calls.length = 0;
    selectResult.current = { data: [], error: null, count: 0 };
  });

  it("writes only the canonical Community report payload", async () => {
    insert.mockResolvedValue({ error: null });

    await communityReportService.report(validInput);

    expect(insert).toHaveBeenCalledWith({
      target_type: "post",
      target_id: validInput.targetId,
      reason: "spam",
      description: "Repeated promotion",
    });
  });

  it("partitions every target type by the destination that exists server-side", () => {
    expect(
      [
        ...COMMUNITY_REPORT_REVIEWABLE_TARGET_TYPES,
        ...COMMUNITY_REPORT_RECORD_ONLY_TARGET_TYPES,
      ].sort(),
    ).toEqual([...COMMUNITY_REPORT_TARGET_TYPES].sort());
    expect(communityReportDestination("post")).toBe("moderation_queue");
    expect(communityReportDestination("comment")).toBe("moderation_queue");
    for (const targetType of COMMUNITY_REPORT_RECORD_ONLY_TARGET_TYPES) {
      expect(communityReportDestination(targetType)).toBe("record_only");
    }
  });

  it("reports record_only honestly for targets without a review queue", async () => {
    insert.mockResolvedValue({ error: null });

    await expect(
      communityReportService.report({
        ...validInput,
        targetType: "lost_found_post",
      }),
    ).resolves.toEqual({ destination: "record_only" });
    await expect(communityReportService.report(validInput)).resolves.toEqual({
      destination: "moderation_queue",
    });
  });

  it("lists only pending record-only reports, dropping drift rows", async () => {
    selectResult.current = {
      data: [
        {
          id: "00000000-0000-4000-8000-000000000401",
          target_type: "question",
          target_id: "00000000-0000-4000-8000-000000000402",
          reason: "harassment",
          description: "relato do denunciante",
          status: "pending",
          reporter_profile_id: "00000000-0000-4000-8000-000000000403",
          created_at: "2026-12-01T12:00:00.000Z",
        },
        {
          id: "00000000-0000-4000-8000-000000000404",
          target_type: "post",
          target_id: "00000000-0000-4000-8000-000000000405",
          reason: "spam",
          description: null,
          status: "pending",
          reporter_profile_id: "00000000-0000-4000-8000-000000000403",
          created_at: "2026-12-01T12:01:00.000Z",
        },
        {
          id: "00000000-0000-4000-8000-000000000406",
          target_type: "answer",
          target_id: "00000000-0000-4000-8000-000000000407",
          reason: "spam",
          description: "   ",
          status: "dismissed",
          reporter_profile_id: "00000000-0000-4000-8000-000000000403",
          created_at: "2026-12-01T12:02:00.000Z",
        },
      ],
      error: null,
      count: 3,
    };

    const page = await communityReportService.listPendingRecordOnlyReports({
      offset: 0,
      pageSize: 12,
    });

    expect(page.items).toEqual([
      {
        id: "00000000-0000-4000-8000-000000000401",
        targetType: "question",
        targetId: "00000000-0000-4000-8000-000000000402",
        reason: "harassment",
        description: "relato do denunciante",
        status: "pending",
        reporterProfileId: "00000000-0000-4000-8000-000000000403",
        createdAt: "2026-12-01T12:00:00.000Z",
      },
    ]);
    expect(selectChain.calls).toContainEqual([
      "in",
      "target_type",
      [
        "profile",
        "lost_found_post",
        "lost_found_comment",
        "question",
        "answer",
      ],
    ]);
    expect(selectChain.calls).toContainEqual([
      "in",
      "status",
      ["pending", "under_review"],
    ]);
    expect(selectChain.calls).toContainEqual(["range", 0, 11]);
  });

  it("maps a vanished target (P0002) to an honest message", async () => {
    insert.mockResolvedValue({
      error: { code: "P0002", message: "community_report_target_not_found" },
    });

    await expect(communityReportService.report(validInput)).rejects.toThrow(
      "nao existe mais",
    );
  });

  it("rejects unknown reason codes before reaching Supabase", async () => {
    await expect(
      communityReportService.report({
        ...validInput,
        reason: "legacy_reason" as never,
      }),
    ).rejects.toThrow("dados da denuncia sao invalidos");
    expect(insert).not.toHaveBeenCalled();
  });

  it("does not expose raw database errors to the interface", async () => {
    insert.mockResolvedValue({
      error: { code: "XX000", message: "internal schema detail" },
    });

    await expect(communityReportService.report(validInput)).rejects.toThrow(
      "Nao foi possivel enviar a denuncia.",
    );
  });
});
