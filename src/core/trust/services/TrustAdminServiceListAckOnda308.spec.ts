import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc },
}));

import { TrustAdminService } from "./TrustAdminService";

function eventRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "evt-2",
    actor_profile_id: "profile-reporter",
    actor_role: "customer",
    subject_profile_id: "profile-subject",
    subject_role: "merchant",
    context_type: "classified",
    context_id: "ad-1",
    event_type: "incident",
    rating: null,
    reason_code: "classified_comment_spam",
    severity: "high",
    visibility: "admin_only",
    description: "Denuncia",
    evidence: {},
    status: "active",
    reviewed_by_profile_id: null,
    reviewed_at: null,
    resolution_notes: null,
    created_at: "2026-12-18T10:00:00.000Z",
    updated_at: "2026-12-18T10:00:00.000Z",
    ...overrides,
  };
}

function actionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "act-2",
    trust_event_id: "evt-2",
    subject_profile_id: "profile-subject",
    subject_role: "merchant",
    action_type: "warning",
    applied_by_profile_id: "profile-admin",
    reason: "Denuncia procedente",
    notes: null,
    starts_at: "2026-12-18T10:00:00.000Z",
    ends_at: null,
    metadata: {},
    created_at: "2026-12-18T10:00:00.000Z",
    ...overrides,
  };
}

describe("TrustAdminService — ack de leitura conferido (onda 308A)", () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  it("listEvents aceita pagina valida e vazio provado", async () => {
    rpc.mockResolvedValueOnce({
      data: [
        eventRow(),
        eventRow({ id: "evt-1", created_at: "2026-12-18T09:00:00.000Z" }),
      ],
      error: null,
    });
    await expect(
      TrustAdminService.listEvents({
        limit: 50,
        contextType: "classified",
        status: "active",
      }),
    ).resolves.toHaveLength(2);

    rpc.mockResolvedValueOnce({ data: [], error: null });
    await expect(TrustAdminService.listEvents()).resolves.toEqual([]);
  });

  it.each([null, undefined, {}, "evt-1"])(
    "listEvents rejeita payload %s em vez de fila limpa inventada",
    async (data) => {
      rpc.mockResolvedValue({ data, error: null });
      await expect(TrustAdminService.listEvents()).rejects.toThrow(
        /Lista de moderacao invalida/,
      );
    },
  );

  it("listEvents rejeita linha de outro status/contexto que o comandado", async () => {
    rpc.mockResolvedValueOnce({
      data: [eventRow({ status: "dismissed" })],
      error: null,
    });
    await expect(
      TrustAdminService.listEvents({ status: "active" }),
    ).rejects.toThrow(/outro status/);

    rpc.mockResolvedValueOnce({
      data: [eventRow({ context_type: "community" })],
      error: null,
    });
    await expect(
      TrustAdminService.listEvents({ contextType: "classified" }),
    ).rejects.toThrow(/outro contexto/);
  });

  it("listEvents rejeita duplicado, fora de ordem e pagina maior que o limit", async () => {
    rpc.mockResolvedValueOnce({ data: [eventRow(), eventRow()], error: null });
    await expect(TrustAdminService.listEvents()).rejects.toThrow(/duplicada/);

    rpc.mockResolvedValueOnce({
      data: [
        eventRow({ id: "evt-1", created_at: "2026-12-18T09:00:00.000Z" }),
        eventRow(),
      ],
      error: null,
    });
    await expect(TrustAdminService.listEvents()).rejects.toThrow(/ordem/);

    rpc.mockResolvedValueOnce({
      data: [
        eventRow(),
        eventRow({ id: "evt-1", created_at: "2026-12-18T09:00:00.000Z" }),
      ],
      error: null,
    });
    await expect(TrustAdminService.listEvents({ limit: 1 })).rejects.toThrow(
      /maior que o limit/,
    );
  });

  it("listEvents rejeita linha malformada e linha antes do cursor comandado", async () => {
    rpc.mockResolvedValueOnce({
      data: [eventRow({ reason_code: "  " })],
      error: null,
    });
    await expect(TrustAdminService.listEvents()).rejects.toThrow(/malformado/);

    rpc.mockResolvedValueOnce({ data: [eventRow()], error: null });
    await expect(
      TrustAdminService.listEvents({
        cursor: { createdAt: "2026-12-18T09:00:00.000Z", id: "evt-9" },
      }),
    ).rejects.toThrow(/cursor/);
  });

  it.each([Number.NaN, 0, -1, 201, 1.5])(
    "listEvents rejeita limit invalido %s antes da RPC",
    async (limit) => {
      await expect(TrustAdminService.listEvents({ limit })).rejects.toThrow(
        /limit/,
      );
      expect(rpc).not.toHaveBeenCalled();
    },
  );

  it("listActions aceita pagina valida e rejeita null/malformada", async () => {
    rpc.mockResolvedValueOnce({ data: [actionRow()], error: null });
    await expect(TrustAdminService.listActions({ limit: 50 })).resolves.toHaveLength(1);

    rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(TrustAdminService.listActions()).rejects.toThrow(
      /nao e uma lista/,
    );

    rpc.mockResolvedValueOnce({
      data: [actionRow({ action_type: "ban_permanent" })],
      error: null,
    });
    await expect(TrustAdminService.listActions()).rejects.toThrow(/malformada/);
  });

  it("propaga erro da RPC sem converter em vazio", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("rpc down") });
    await expect(TrustAdminService.listEvents()).rejects.toThrow("rpc down");
    await expect(TrustAdminService.listActions()).rejects.toThrow("rpc down");
  });
});
