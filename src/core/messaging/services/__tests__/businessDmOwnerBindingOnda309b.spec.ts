import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 309B (mensagens): resposta do RPC/realtime sem amarra de dono/conversa.
// Antes, o servico validava o formato (zod) mas aceitava linha de outra
// conta/conversa: preview alheio entrava na inbox, mensagem de outra thread
// entrava na conversa aberta e o retorno do envio podia confirmar sucesso
// com mensagem de outra conversa/remetente.

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  subscribe: vi.fn(),
  trackError: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: mocks.rpc },
}));
vi.mock("@/core/realtime", () => ({
  realtimeService: { subscribeToBusinessDirectMessages: mocks.subscribe },
}));
vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: mocks.trackError,
}));

import { BusinessDirectMessagingService } from "../BusinessDirectMessagingService";

const PROFILE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_PROFILE_ID = "99999999-9999-4999-8999-999999999999";
const BUSINESS_ID = "22222222-2222-4222-8222-222222222222";
const BUSINESS_PROFILE_ID = "33333333-3333-4333-8333-333333333333";
const THREAD_ID = "44444444-4444-4444-8444-444444444444";
const OTHER_THREAD_ID = "77777777-7777-4777-8777-777777777777";

function previewRow(overrides: Record<string, unknown> = {}) {
  return {
    id: THREAD_ID,
    business_id: BUSINESS_ID,
    business_name: "Mercado Horizonte",
    business_slug: "mercado-horizonte",
    business_profile_id: BUSINESS_PROFILE_ID,
    business_avatar_url: "",
    customer_profile_id: PROFILE_ID,
    customer_name: "Cliente",
    customer_avatar_url: "",
    counterparty_profile_id: BUSINESS_PROFILE_ID,
    counterparty_name: "Mercado Horizonte",
    counterparty_avatar_url: "",
    participant_role: "customer" as const,
    last_message_at: "2026-09-21T12:00:00+00:00",
    last_message_text: "Mensagem",
    unread_count: 0,
    blocked_by_me: false,
    blocked_by_other: false,
    closed_at: null,
    created_at: "2026-09-21T11:00:00+00:00",
    ...overrides,
  };
}

function messageRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "60000000-0000-4000-8000-000000000001",
    thread_id: THREAD_ID,
    sender_profile_id: PROFILE_ID,
    body: "Ola",
    is_removed: false,
    created_at: "2026-09-21T12:00:00+00:00",
    ...overrides,
  };
}

const service = new BusinessDirectMessagingService();

describe("BusinessDirectMessagingService owner binding (onda 309B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("inbox: preview de outra conta (papel customer) nao entra", async () => {
    mocks.rpc.mockResolvedValue({
      data: [previewRow({ customer_profile_id: OTHER_PROFILE_ID })],
      error: null,
    });
    await expect(
      service.listConversationPreviews({ profileId: PROFILE_ID }),
    ).rejects.toThrow("Invalid Business Direct Messaging inbox response");
  });

  it("inbox: papel business exige ser o perfil da empresa e contraparte cliente", async () => {
    mocks.rpc.mockResolvedValue({
      data: [
        previewRow({
          participant_role: "business",
          customer_profile_id: OTHER_PROFILE_ID,
          counterparty_profile_id: OTHER_PROFILE_ID,
        }),
      ],
      error: null,
    });
    await expect(
      service.listConversationPreviews({ profileId: PROFILE_ID }),
    ).rejects.toThrow("Invalid Business Direct Messaging inbox response");

    mocks.rpc.mockResolvedValue({
      data: [
        previewRow({
          participant_role: "business",
          business_profile_id: PROFILE_ID,
          customer_profile_id: OTHER_PROFILE_ID,
          counterparty_profile_id: OTHER_PROFILE_ID,
        }),
      ],
      error: null,
    });
    const page = await service.listConversationPreviews({
      profileId: PROFILE_ID,
    });
    expect(page.items).toHaveLength(1);
  });

  it("inbox: contraparte divergente do papel nao entra", async () => {
    mocks.rpc.mockResolvedValue({
      data: [previewRow({ counterparty_profile_id: OTHER_PROFILE_ID })],
      error: null,
    });
    await expect(
      service.listConversationPreviews({ profileId: PROFILE_ID }),
    ).rejects.toThrow("Invalid Business Direct Messaging inbox response");
  });

  it("mensagens: linha de outra conversa nao entra na pagina", async () => {
    mocks.rpc.mockResolvedValue({
      data: [messageRow(), messageRow({ id: "60000000-0000-4000-8000-000000000002", thread_id: OTHER_THREAD_ID })],
      error: null,
    });
    await expect(
      service.listMessagePage({ profileId: PROFILE_ID, threadId: THREAD_ID }),
    ).rejects.toThrow("Invalid Business Direct Messaging message response");
  });

  it("envio: retorno de outra conversa ou outro remetente nao confirma sucesso", async () => {
    mocks.rpc.mockResolvedValue({
      data: [messageRow({ thread_id: OTHER_THREAD_ID })],
      error: null,
    });
    await expect(
      service.sendMessage({ profileId: PROFILE_ID, threadId: THREAD_ID, body: "Ola" }),
    ).rejects.toThrow("Invalid Business Direct Messaging send response");

    mocks.rpc.mockResolvedValue({
      data: [messageRow({ sender_profile_id: OTHER_PROFILE_ID })],
      error: null,
    });
    await expect(
      service.sendMessage({ profileId: PROFILE_ID, threadId: THREAD_ID, body: "Ola" }),
    ).rejects.toThrow("Invalid Business Direct Messaging send response");
  });

  it("envio: retorno legitimo (caixa do uuid divergente) segue aceito", async () => {
    mocks.rpc.mockResolvedValue({
      data: [messageRow({ thread_id: THREAD_ID.toUpperCase(), sender_profile_id: PROFILE_ID.toUpperCase() })],
      error: null,
    });
    await expect(
      service.sendMessage({ profileId: PROFILE_ID, threadId: THREAD_ID, body: "Ola" }),
    ).resolves.toMatchObject({ body: "Ola" });
  });

  it("realtime: evento de outra conversa e ignorado, o da conversa entra", () => {
    const callback = vi.fn();
    service.subscribeToThread(THREAD_ID, callback);
    const handler = mocks.subscribe.mock.calls[0][1] as (row: unknown) => void;

    handler(messageRow({ thread_id: OTHER_THREAD_ID }));
    expect(callback).not.toHaveBeenCalled();

    handler(messageRow());
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(
      expect.objectContaining({ thread_id: THREAD_ID }),
    );
  });
});
