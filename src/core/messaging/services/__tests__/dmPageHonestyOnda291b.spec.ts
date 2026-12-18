import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 291B (mensagens): payload nulo != caixa/thread vazia e limite de
// pagina honesto nos tres provedores de inbox. Antes, `data ?? []`
// transformava resposta nula do RPC (sem erro) em inbox vazia
// indistinguivel da legitima, e `limit: NaN` atravessava o clamp ate o
// `p_limit` do servidor e o `slice(0, NaN)` que apaga a lista.

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: mocks.rpc, from: vi.fn() },
}));
vi.mock("@/core/realtime", () => ({
  realtimeService: {
    subscribeToBusinessDirectMessages: vi.fn(),
    subscribeToCommunityDirectMessages: vi.fn(),
    subscribeToClassifiedMessages: vi.fn(),
  },
}));
vi.mock("@/core/classifieds/services", () => ({
  classifiedUrlService: { buildPublicUrl: vi.fn(() => "/x") },
  getClassifiedById: vi.fn(async () => null),
}));
vi.mock("@/core/profiles/services", () => ({
  profileService: { getProfileById: vi.fn(async () => null) },
}));
vi.mock("@/core/trust", () => ({
  TrustIncidentService: { reportClassifiedMessage: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/shared/utils/logger", () => ({ logger: { error: vi.fn() } }));

import { normalizeMessagingPageLimit } from "../../pageLimit";
import { BusinessDirectMessagingService } from "../BusinessDirectMessagingService";
import { ClassifiedMessagingService } from "../ClassifiedMessagingService";
import { CommunityDirectMessagingService } from "../CommunityDirectMessagingService";

const PROFILE_ID = "11111111-1111-4111-8111-111111111111";
const THREAD_ID = "44444444-4444-4444-8444-444444444444";

const business = new BusinessDirectMessagingService();
const community = new CommunityDirectMessagingService();
const classified = new ClassifiedMessagingService();

describe("normalizeMessagingPageLimit (onda 291B)", () => {
  it("ausente ou nao-finito volta ao padrao declarado", () => {
    expect(normalizeMessagingPageLimit(undefined, 30)).toBe(30);
    expect(normalizeMessagingPageLimit(Number.NaN, 30)).toBe(30);
    expect(normalizeMessagingPageLimit(Number.POSITIVE_INFINITY, 50)).toBe(50);
    expect(normalizeMessagingPageLimit("30", 30)).toBe(30);
  });

  it("trunca fracao e forca a faixa [1, 50] ja declarada", () => {
    expect(normalizeMessagingPageLimit(30.9, 30)).toBe(30);
    expect(normalizeMessagingPageLimit(0, 30)).toBe(1);
    expect(normalizeMessagingPageLimit(-5, 30)).toBe(1);
    expect(normalizeMessagingPageLimit(999, 30)).toBe(50);
  });
});

describe("payload nulo nao vira vazio (onda 291B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("Business: inbox e thread nulas lancam; [] legitimo segue vazio", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await expect(
      business.listConversationPreviews({ profileId: PROFILE_ID }),
    ).rejects.toThrow(/invalid business direct messaging inbox/i);
    await expect(
      business.listMessagePage({ profileId: PROFILE_ID, threadId: THREAD_ID }),
    ).rejects.toThrow(/invalid business direct messaging message/i);

    mocks.rpc.mockResolvedValue({ data: [], error: null });
    await expect(
      business.listConversationPreviews({ profileId: PROFILE_ID }),
    ).resolves.toEqual({ items: [], nextCursor: null });
    await expect(
      business.listMessagePage({ profileId: PROFILE_ID, threadId: THREAD_ID }),
    ).resolves.toEqual({ items: [], nextCursor: null });
  });

  it("Community: inbox e thread nulas lancam; [] legitimo segue vazio", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await expect(
      community.listConversationPreviews({ profileId: PROFILE_ID }),
    ).rejects.toThrow(/invalid community direct messaging inbox/i);
    await expect(
      community.listMessagePage({ profileId: PROFILE_ID, threadId: THREAD_ID }),
    ).rejects.toThrow(/invalid community direct messaging message/i);

    mocks.rpc.mockResolvedValue({ data: [], error: null });
    await expect(
      community.listConversationPreviews({ profileId: PROFILE_ID }),
    ).resolves.toEqual({ items: [], nextCursor: null });
  });

  it("Classified: inbox nula lanca; [] legitimo segue vazio", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await expect(
      classified.listConversationPreviews({ profileId: PROFILE_ID }),
    ).rejects.toThrow(/invalid classified conversation preview/i);

    mocks.rpc.mockResolvedValue({ data: [], error: null });
    await expect(
      classified.listConversationPreviews({ profileId: PROFILE_ID }),
    ).resolves.toEqual({ items: [], nextCursor: null });
  });

  it("envio sem ack (payload nulo) continua lancando, nunca finge enviado", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    await expect(
      business.sendMessage({
        profileId: PROFILE_ID,
        threadId: THREAD_ID,
        body: "ola",
      }),
    ).rejects.toThrow(/invalid business direct messaging send/i);
    await expect(
      community.sendMessage({
        profileId: PROFILE_ID,
        threadId: THREAD_ID,
        body: "ola",
      }),
    ).rejects.toThrow(/invalid community direct messaging send/i);
  });

  it("limit NaN/fracao nao chega cru ao RPC (p_limit = limite+1 saneado)", async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });

    await business.listConversationPreviews({
      profileId: PROFILE_ID,
      limit: Number.NaN,
    });
    expect(mocks.rpc).toHaveBeenLastCalledWith(
      "list_business_direct_thread_previews",
      expect.objectContaining({ p_limit: 31 }),
    );

    await community.listMessagePage({
      profileId: PROFILE_ID,
      threadId: THREAD_ID,
      limit: 2.9,
    });
    expect(mocks.rpc).toHaveBeenLastCalledWith(
      "list_community_direct_messages",
      expect.objectContaining({ p_limit: 3 }),
    );

    await classified.listConversationPreviews({
      profileId: PROFILE_ID,
      limit: Number.POSITIVE_INFINITY,
    });
    expect(mocks.rpc).toHaveBeenLastCalledWith(
      "list_classified_conversation_previews",
      expect.objectContaining({ p_limit: 31 }),
    );
  });
});
