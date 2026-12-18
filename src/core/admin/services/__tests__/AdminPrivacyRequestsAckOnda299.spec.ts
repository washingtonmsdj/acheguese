import { beforeEach, describe, expect, it, vi } from "vitest";

const broker = vi.hoisted(() => vi.fn());
vi.mock(
  "@/core/infrastructure/edge-functions/edgeFunctionBroker",
  () => ({ invokeSupabaseBroker: broker }),
);

import { adminPrivacyRequestsService } from "../AdminPrivacyRequestsService";

const summary = {
  id: "req-1",
  request_type: "deletion",
  status: "received",
  submitted_at: "2026-12-18T00:00:00Z",
  updated_at: "2026-12-18T00:00:00Z",
  resolved_at: null,
  linked_user: true,
};
const detail = {
  id: "req-1",
  user_id: "user-1",
  requester_name: "Titular",
  requester_email: "titular@example.com",
  request_type: "deletion",
  subject: "Excluir",
  message: "Pedido",
  status: "received",
  submitted_at: summary.submitted_at,
  updated_at: summary.updated_at,
  resolved_at: null,
  history: [
    {
      event_type: "submitted",
      from_status: null,
      to_status: "received",
      occurred_at: summary.submitted_at,
    },
  ],
};

describe("AdminPrivacyRequestsService ack/forma (onda 299A)", () => {
  beforeEach(() => broker.mockReset());

  it("lista valida e vazia provada passam", async () => {
    broker.mockResolvedValueOnce({ items: [summary], total: 1, page: 1, pageSize: 25 });
    await expect(adminPrivacyRequestsService.listRequests()).resolves.toMatchObject({ total: 1 });
    broker.mockResolvedValueOnce({ items: [], total: 0, page: 1, pageSize: 25 });
    await expect(adminPrivacyRequestsService.listRequests()).resolves.toMatchObject({ items: [] });
  });

  it.each([
    null,
    { items: null, total: 0, page: 1, pageSize: 25 },
    { items: [], total: -1, page: 1, pageSize: 25 },
    { items: [summary], total: 0, page: 1, pageSize: 25 },
    { items: [], total: 0, page: 2, pageSize: 25 },
    { items: [{ ...summary, status: "desconhecido" }], total: 1, page: 1, pageSize: 25 },
    { items: [summary, summary], total: 2, page: 1, pageSize: 25 },
  ])("lista malformada rejeita, nunca vira fila vazia: %j", async (payload) => {
    broker.mockResolvedValue(payload);
    await expect(adminPrivacyRequestsService.listRequests()).rejects.toThrow(/invalida/);
  });

  it("paginacao invalida rejeita antes do broker", async () => {
    await expect(adminPrivacyRequestsService.listRequests({ page: 0 })).rejects.toThrow();
    await expect(adminPrivacyRequestsService.listRequests({ pageSize: 1.5 })).rejects.toThrow();
    expect(broker).not.toHaveBeenCalled();
  });

  it("detalhe de outro pedido ou historico malformado rejeita", async () => {
    broker.mockResolvedValueOnce({ ...detail, id: "req-2" });
    await expect(adminPrivacyRequestsService.getRequest("req-1")).rejects.toThrow(/invalida/);
    broker.mockResolvedValueOnce({ ...detail, history: [{ event_type: "x" }] });
    await expect(adminPrivacyRequestsService.getRequest("req-1")).rejects.toThrow(/invalida/);
    broker.mockResolvedValueOnce(detail);
    await expect(adminPrivacyRequestsService.getRequest(" req-1 ")).resolves.toMatchObject({ id: "req-1" });
  });

  it("transicao so tem sucesso com ack do mesmo pedido e status comandado", async () => {
    broker.mockResolvedValueOnce({ id: "req-1", status: "in_review", updated_at: "t", resolved_at: null });
    await expect(
      adminPrivacyRequestsService.transitionRequest("req-1", "in_review"),
    ).resolves.toMatchObject({ status: "in_review" });

    for (const ack of [
      null,
      { id: "req-2", status: "in_review", updated_at: "t", resolved_at: null },
      { id: "req-1", status: "received", updated_at: "t", resolved_at: null },
      { id: "req-1", status: "completed", updated_at: "t", resolved_at: null },
    ]) {
      broker.mockResolvedValueOnce(ack);
      await expect(
        adminPrivacyRequestsService.transitionRequest("req-1", "in_review"),
      ).rejects.toThrow(/invalida/);
    }
  });

  it("id em branco e retorno a received rejeitam antes do broker", async () => {
    await expect(adminPrivacyRequestsService.getRequest("  ")).rejects.toThrow();
    await expect(
      adminPrivacyRequestsService.transitionRequest("req-1", "received" as never),
    ).rejects.toThrow();
    expect(broker).not.toHaveBeenCalled();
  });
});
