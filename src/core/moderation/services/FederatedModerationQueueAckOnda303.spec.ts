import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc },
}));

import { federatedModerationQueueService } from "./FederatedModerationQueueService";

const row = (overrides: Record<string, unknown> = {}) => ({
  domain: "classified",
  report_id: "00000000-0000-4000-8000-000000000002",
  target_type: "classified",
  target_id: "00000000-0000-4000-8000-000000000102",
  reason_code: "fraud",
  queue_state: "open",
  source_status: "pending",
  created_at: "2026-07-15T12:02:00.000Z",
  report_count: 1,
  ...overrides,
});

describe("FederatedModerationQueueService ack (onda 303A)", () => {
  beforeEach(() => rpc.mockReset());

  it("payload nulo nao e fila vazia provada", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(federatedModerationQueueService.listPage()).rejects.toThrow();
  });

  it("vazio provado continua vazio sem cursor", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await expect(federatedModerationQueueService.listPage()).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
  });

  it("rejeita linha de outro estado ou dominio comandado", async () => {
    rpc.mockResolvedValue({
      data: [row({ queue_state: "resolved" })],
      error: null,
    });
    await expect(
      federatedModerationQueueService.listPage({ state: "open" }),
    ).rejects.toThrow("federated_moderation_state_mismatch");

    rpc.mockResolvedValue({ data: [row({ domain: "ride" })], error: null });
    await expect(
      federatedModerationQueueService.listPage({ domain: "classified" }),
    ).rejects.toThrow("federated_moderation_domain_mismatch");
  });

  it("rejeita pagina maior que limit+1, duplicado e fora de ordem", async () => {
    rpc.mockResolvedValue({
      data: [
        row(),
        row({
          report_id: "00000000-0000-4000-8000-000000000001",
          created_at: "2026-07-15T12:01:00.000Z",
        }),
        row({
          report_id: "00000000-0000-4000-8000-000000000000",
          created_at: "2026-07-15T12:00:00.000Z",
        }),
      ],
      error: null,
    });
    await expect(
      federatedModerationQueueService.listPage({ limit: 1 }),
    ).rejects.toThrow("federated_moderation_page_overflow");

    rpc.mockResolvedValue({
      data: [row(), row({ created_at: "2026-07-15T12:01:00.000Z" })],
      error: null,
    });
    await expect(federatedModerationQueueService.listPage()).rejects.toThrow(
      "federated_moderation_duplicate_item",
    );

    rpc.mockResolvedValue({
      data: [
        row({ created_at: "2026-07-15T12:01:00.000Z" }),
        row({
          report_id: "00000000-0000-4000-8000-000000000001",
          created_at: "2026-07-15T12:02:00.000Z",
        }),
      ],
      error: null,
    });
    await expect(federatedModerationQueueService.listPage()).rejects.toThrow(
      "federated_moderation_order_mismatch",
    );
  });

  it("rejeita linha que nao esta depois do cursor comandado", async () => {
    rpc.mockResolvedValue({ data: [row()], error: null });
    await expect(
      federatedModerationQueueService.listPage({
        cursor: {
          createdAt: "2026-07-15T12:02:00.000Z",
          domain: "classified",
          reportId: "00000000-0000-4000-8000-000000000002",
        },
      }),
    ).rejects.toThrow("federated_moderation_order_mismatch");
  });

  it("rejeita entrada invalida antes da RPC e texto so com espacos", async () => {
    await expect(
      federatedModerationQueueService.listPage({ limit: Number.NaN }),
    ).rejects.toThrow("invalid_federated_moderation_limit");
    await expect(
      federatedModerationQueueService.listPage({
        domain: "classified",
        cursor: {
          createdAt: "2026-07-15T12:02:00.000Z",
          domain: "ride",
          reportId: "00000000-0000-4000-8000-000000000002",
        },
      }),
    ).rejects.toThrow("federated_moderation_cursor_domain_mismatch");
    expect(rpc).not.toHaveBeenCalled();

    rpc.mockResolvedValue({ data: [row({ reason_code: "   " })], error: null });
    await expect(federatedModerationQueueService.listPage()).rejects.toThrow();
  });
});
