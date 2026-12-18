import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  subscribe: vi.fn(),
  trackError: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: mocks.rpc, from: mocks.from },
}));
vi.mock("@/core/classifieds/services", () => ({
  classifiedUrlService: { buildPublicUrl: vi.fn(() => "/c/x") },
  getClassifiedById: vi.fn(async () => null),
}));
vi.mock("@/core/profiles/services", () => ({
  profileService: { getProfileById: vi.fn(async () => null) },
}));
vi.mock("@/core/trust", () => ({
  TrustIncidentService: { reportClassifiedMessage: vi.fn() },
}));
vi.mock("@/core/realtime", () => ({
  realtimeService: { subscribeToClassifiedMessages: mocks.subscribe },
}));
vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: mocks.trackError,
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn() },
}));

import { ClassifiedMessagingService } from "../ClassifiedMessagingService";

const PROFILE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const STRANGER_ID = "33333333-3333-4333-8333-333333333333";
const CONVERSATION_ID = "44444444-4444-4444-8444-444444444444";
const OTHER_CONVERSATION_ID = "55555555-5555-4555-8555-555555555555";
const CLASSIFIED_ID = "66666666-6666-4666-8666-666666666666";

function previewRow(overrides: Record<string, unknown> = {}) {
  return {
    id: CONVERSATION_ID,
    classified_id: CLASSIFIED_ID,
    buyer_id: PROFILE_ID,
    seller_id: OTHER_ID,
    status: "active",
    last_message_at: "2026-07-15T12:00:00+00:00",
    created_at: "2026-07-15T10:00:00+00:00",
    updated_at: "2026-07-15T12:00:00+00:00",
    is_active: true,
    blocked_by: null,
    block_reason: null,
    classified_title: "Anuncio",
    classified_price: 100,
    classified_photo: "",
    classified_public_id: null,
    classified_slug: null,
    other_user_id: OTHER_ID,
    other_user_name: "Pessoa",
    other_user_avatar: "",
    last_message_text: "Oi",
    unread_count: 0,
    ...overrides,
  };
}

function messageRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "77777777-7777-4777-8777-777777777777",
    conversation_id: CONVERSATION_ID,
    sender_profile_id: PROFILE_ID,
    text: "Oi",
    created_at: "2026-07-15T12:00:00+00:00",
    read_at: null,
    ...overrides,
  };
}

describe("ClassifiedMessagingService owner binding (onda 311B)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("inbox: preview de conversa alheia nao entra na caixa do dono", async () => {
    mocks.rpc.mockResolvedValue({
      data: [previewRow({ buyer_id: STRANGER_ID })],
      error: null,
    });
    await expect(
      new ClassifiedMessagingService().listConversationPreviews({
        profileId: PROFILE_ID,
      }),
    ).rejects.toThrow("Invalid classified conversation preview response");
  });

  it("inbox: other_user divergente da contraparte e invalido", async () => {
    mocks.rpc.mockResolvedValue({
      data: [previewRow({ other_user_id: STRANGER_ID })],
      error: null,
    });
    await expect(
      new ClassifiedMessagingService().listConversationPreviews({
        profileId: PROFILE_ID,
      }),
    ).rejects.toThrow("Invalid classified conversation preview response");
  });

  it("inbox: preview legitimo do vendedor passa", async () => {
    mocks.rpc.mockResolvedValue({
      data: [
        previewRow({
          buyer_id: OTHER_ID,
          seller_id: PROFILE_ID,
          other_user_id: OTHER_ID,
        }),
      ],
      error: null,
    });
    const page = await new ClassifiedMessagingService().listConversationPreviews(
      { profileId: PROFILE_ID },
    );
    expect(page.items).toHaveLength(1);
  });

  it("mensagens: linha de outra conversa nao entra na thread", async () => {
    mocks.from.mockReturnValue({
      select: () => ({
        eq: () => ({
          order: async () => ({
            data: [messageRow({ conversation_id: OTHER_CONVERSATION_ID })],
            error: null,
          }),
        }),
      }),
    });
    await expect(
      new ClassifiedMessagingService().listMessages(CONVERSATION_ID),
    ).rejects.toThrow("Invalid classified message response");
  });

  it("envio: retorno de outra conversa nao confirma sucesso", async () => {
    mocks.rpc.mockResolvedValue({
      data: messageRow({ conversation_id: OTHER_CONVERSATION_ID }),
      error: null,
    });
    await expect(
      new ClassifiedMessagingService().sendMessage({
        conversation_id: CONVERSATION_ID,
        text: "Oi",
      }),
    ).rejects.toThrow("Invalid classified send response");
  });

  it("envio: retorno nulo nao confirma sucesso", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await expect(
      new ClassifiedMessagingService().sendMessage({
        conversation_id: CONVERSATION_ID,
        text: "Oi",
      }),
    ).rejects.toThrow("Invalid classified send response");
  });

  it("criar conversa: retorno de outro anuncio nao confirma sucesso", async () => {
    mocks.rpc.mockResolvedValue({
      data: {
        id: CONVERSATION_ID,
        classified_id: OTHER_CONVERSATION_ID,
        buyer_id: PROFILE_ID,
        seller_id: OTHER_ID,
      },
      error: null,
    });
    await expect(
      new ClassifiedMessagingService().findOrCreateConversation(CLASSIFIED_ID),
    ).rejects.toThrow("Invalid classified conversation response");
  });

  it("realtime: evento de outra conversa e ignorado", () => {
    const callback = vi.fn();
    new ClassifiedMessagingService().subscribeToConversationMessages(
      CONVERSATION_ID,
      callback,
    );
    const handler = mocks.subscribe.mock.calls[0]?.[1] as (
      m: unknown,
    ) => void;
    handler(messageRow({ conversation_id: OTHER_CONVERSATION_ID }));
    handler(messageRow());
    expect(callback).toHaveBeenCalledOnce();
    expect(callback).toHaveBeenCalledWith(
      expect.objectContaining({ conversation_id: CONVERSATION_ID }),
    );
  });
});
