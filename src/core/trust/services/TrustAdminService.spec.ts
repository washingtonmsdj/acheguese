import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc },
}));

import { TrustAdminService } from "./TrustAdminService";

describe("TrustAdminService — ack conferido (onda 292A)", () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  it("reviewEvents aceita ack igual aos ids distintos comandados", async () => {
    rpc.mockResolvedValue({ data: 2, error: null });

    await expect(
      TrustAdminService.reviewEvents({
        eventIds: ["evt-1", "evt-2", "evt-1"],
        status: "dismissed",
      }),
    ).resolves.toBe(2);
    expect(rpc).toHaveBeenCalledWith(
      "review_trust_events_admin",
      expect.objectContaining({ p_event_ids: ["evt-1", "evt-2"] }),
    );
  });

  it.each([null, 0, 1, 3, 1.5, "2"])(
    "reviewEvents rejeita ack invalido %s em vez de sucesso falso",
    async (data) => {
      rpc.mockResolvedValue({ data, error: null });

      await expect(
        TrustAdminService.reviewEvents({
          eventIds: ["evt-1", "evt-2"],
          status: "confirmed",
        }),
      ).rejects.toThrow(/Confirmacao invalida/);
    },
  );

  it("applyAction aceita ack exato e rejeita ack parcial", async () => {
    rpc.mockResolvedValueOnce({ data: 1, error: null });
    await expect(
      TrustAdminService.applyAction({
        eventIds: ["evt-1"],
        actionType: "warning",
        reason: "Denuncia procedente",
      }),
    ).resolves.toBe(1);

    rpc.mockResolvedValueOnce({ data: 0, error: null });
    await expect(
      TrustAdminService.applyAction({
        eventIds: ["evt-1"],
        actionType: "warning",
        reason: "Denuncia procedente",
      }),
    ).rejects.toThrow(/Confirmacao invalida/);
  });

  it("rejeita lote vazio/branco antes de chamar a RPC", async () => {
    await expect(
      TrustAdminService.reviewEvents({ eventIds: ["", "  "], status: "dismissed" }),
    ).rejects.toThrow(/Nenhum evento/);
    await expect(
      TrustAdminService.applyAction({
        eventIds: [],
        actionType: "note_only",
        reason: "Registro",
      }),
    ).rejects.toThrow(/Nenhum evento/);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("propaga erro da RPC sem converter em sucesso", async () => {
    const error = new Error("trust_event_not_found");
    rpc.mockResolvedValue({ data: null, error });

    await expect(
      TrustAdminService.reviewEvents({ eventIds: ["evt-1"], status: "dismissed" }),
    ).rejects.toBe(error);
  });
});
