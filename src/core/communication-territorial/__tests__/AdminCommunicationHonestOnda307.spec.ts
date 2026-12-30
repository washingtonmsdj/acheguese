import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  insertLooseRow,
  selectLooseRows,
  updateLooseRows,
} from "@/integrations/supabase";
import { AdminCommunicationTerritorialService } from "../services/AdminCommunicationTerritorialService";

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: vi.fn(), rpc: vi.fn() },
  selectLooseRows: vi.fn(),
  updateLooseRows: vi.fn(),
  insertLooseRow: vi.fn(),
}));

vi.mock("@/core/infrastructure/edge-functions/edgeFunctionBroker", () => ({
  invokeSupabaseBroker: vi.fn(),
}));

vi.mock("@/core/public-identity", () => ({
  PublicIdentityService: {
    normalize: vi.fn((value: string) => value),
    checkAvailability: vi.fn(),
  },
}));

vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: {
    getCurrentUser: vi.fn(async () => ({ id: "admin-1" })),
  },
}));

const selectMock = vi.mocked(selectLooseRows);
const updateMock = vi.mocked(updateLooseRows);
const insertMock = vi.mocked(insertLooseRow);

function rows(count: number, offset = 0) {
  return Array.from({ length: count }, (_, index) => ({
    id: `row-${offset + index}`,
  }));
}

describe("AdminCommunicationTerritorialService honestidade onda 307", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    insertMock.mockResolvedValue({ error: null });
  });

  it("lista solicitacoes alem do teto antigo de 100 e do teto de 1000", async () => {
    selectMock
      .mockResolvedValueOnce({ data: rows(1000), error: null })
      .mockResolvedValueOnce({ data: rows(5, 1000), error: null });

    const result = await AdminCommunicationTerritorialService.listRequests();

    expect(result).toHaveLength(1005);
    expect(selectMock).toHaveBeenCalledTimes(2);
    expect(selectMock.mock.calls[0][1]).toMatchObject({
      range: { from: 0, to: 999 },
    });
    expect(selectMock.mock.calls[0][1]).not.toHaveProperty("limit");
    expect(selectMock.mock.calls[1][1]).toMatchObject({
      range: { from: 1000, to: 1999 },
    });
    // Ordem estavel: created_at desc com desempate por id.
    expect(selectMock.mock.calls[0][1]?.orderBy).toEqual([
      { column: "created_at", ascending: false },
      { column: "id", ascending: true },
    ]);
  });

  it("payload nulo sem erro rejeita em vez de virar lista vazia", async () => {
    selectMock.mockResolvedValue({ data: null, error: null });

    await expect(
      AdminCommunicationTerritorialService.listChannels(),
    ).rejects.toThrow(/returned no data/);
  });

  it("erro na segunda pagina da auditoria rejeita, sem parcial como real", async () => {
    selectMock
      .mockResolvedValueOnce({ data: rows(1000), error: null })
      .mockResolvedValueOnce({
        data: null,
        error: { message: "boom" },
      });

    await expect(
      AdminCommunicationTerritorialService.listAudit(),
    ).rejects.toThrow(/boom/);
  });

  it("vazio confirmado de territorios continua vazio", async () => {
    selectMock.mockResolvedValue({ data: [], error: null });

    await expect(
      AdminCommunicationTerritorialService.listChannelTerritories("ch-1"),
    ).resolves.toEqual([]);
  });

  it("update de status com 0 linhas rejeita e nao grava auditoria", async () => {
    updateMock.mockResolvedValue({ data: [], error: null });

    await expect(
      AdminCommunicationTerritorialService.updateChannelStatus(
        "missing",
        "suspended",
      ),
    ).rejects.toThrow(/nao encontrado/);
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("update de status com linha afetada resolve e audita", async () => {
    updateMock.mockResolvedValue({ data: [{ id: "ch-1" }], error: null });

    await expect(
      AdminCommunicationTerritorialService.updateChannelStatus(
        "ch-1",
        "suspended",
      ),
    ).resolves.toBeUndefined();
    expect(insertMock).toHaveBeenCalledWith(
      "communication_channel_audit",
      expect.objectContaining({ action_type: "channel_status_updated" }),
    );
  });

  it("update de territorio sem returning rejeita e nao grava auditoria", async () => {
    updateMock.mockResolvedValue({ data: null, error: null });

    await expect(
      AdminCommunicationTerritorialService.updateTerritoryPermissions({
        territoryId: "missing",
        channelId: "ch-1",
        can_publish: false,
      }),
    ).rejects.toThrow(/nao encontrado/);
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("erro de update de territorio propaga sem auditoria", async () => {
    updateMock.mockResolvedValue({
      data: null,
      error: { message: "rls denied" },
    });

    await expect(
      AdminCommunicationTerritorialService.updateTerritoryPermissions({
        territoryId: "t-1",
        channelId: "ch-1",
        can_publish: false,
      }),
    ).rejects.toThrow(/rls denied/);
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("leitura pontual de aprovacao mantem limit 1 e rejeita ausente", async () => {
    selectMock.mockResolvedValue({ data: [], error: null });

    await expect(
      AdminCommunicationTerritorialService.approveRequest("missing"),
    ).rejects.toThrow(/nao encontrada/);
    expect(selectMock.mock.calls[0][1]).toMatchObject({ limit: 1 });
  });
});
