import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 286B (mensagens): erro de leitura != vazio/inexistente/desbloqueado.
// Antes, os quatro reads abaixo engoliam a falha do Supabase e devolviam
// null/[]/false, indistinguiveis do resultado legitimo — o admin via
// "conversa nao encontrada"/thread vazia e o painel de confianca via
// "sem participantes" diante de erro de rede/RLS. Os consumidores ja
// tratam excecao (AdminMessagingService relanca; painel usa react-query).

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: vi.fn(), from: mocks.from },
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
vi.mock("@/core/realtime", () => ({
  realtimeService: { subscribeToClassifiedMessages: vi.fn() },
}));
vi.mock("@/shared/utils/errorTracking", () => ({ trackError: vi.fn() }));
vi.mock("@/shared/utils/logger", () => ({ logger: { error: vi.fn() } }));

import { ClassifiedMessagingService } from "../ClassifiedMessagingService";

const service = new ClassifiedMessagingService();
const readError = new Error("permission denied for table conversations");

/** Query builder encadeavel e thenable, como o do PostgREST. */
function builder(result: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order"]) {
    chain[method] = vi.fn(() => chain);
  }
  chain.maybeSingle = vi.fn(async () => result);
  chain.then = (
    resolve: (value: typeof result) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => Promise.resolve(result).then(resolve, reject);
  return chain;
}

describe("ClassifiedMessagingService read honesty (onda 286B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getConversationWithDetails: erro sobe, ausencia legitima segue null", async () => {
    mocks.from.mockReturnValue(builder({ data: null, error: readError }));
    await expect(
      service.getConversationWithDetails("conv-1", "user-1"),
    ).rejects.toBe(readError);

    mocks.from.mockReturnValue(builder({ data: null, error: null }));
    await expect(
      service.getConversationWithDetails("conv-1", "user-1"),
    ).resolves.toBeNull();
  });

  it("listMessages: erro sobe, thread vazia legitima segue []", async () => {
    mocks.from.mockReturnValue(builder({ data: null, error: readError }));
    await expect(service.listMessages("conv-1")).rejects.toBe(readError);

    mocks.from.mockReturnValue(builder({ data: [], error: null }));
    await expect(service.listMessages("conv-1")).resolves.toEqual([]);
  });

  it("isConversationBlocked: erro sobe (fail-closed), nao vira false", async () => {
    mocks.from.mockReturnValue(builder({ data: null, error: readError }));
    await expect(service.isConversationBlocked("conv-1")).rejects.toBe(
      readError,
    );

    mocks.from.mockReturnValue(
      builder({ data: { status: "blocked" }, error: null }),
    );
    await expect(service.isConversationBlocked("conv-1")).resolves.toBe(true);

    mocks.from.mockReturnValue(builder({ data: null, error: null }));
    await expect(service.isConversationBlocked("conv-1")).resolves.toBe(false);
  });

  it("listConversationParticipantsByClassified: erro e payload nulo sobem", async () => {
    mocks.from.mockReturnValue(builder({ data: null, error: readError }));
    await expect(
      service.listConversationParticipantsByClassified("classified-1"),
    ).rejects.toBe(readError);

    mocks.from.mockReturnValue(builder({ data: null, error: null }));
    await expect(
      service.listConversationParticipantsByClassified("classified-1"),
    ).rejects.toThrow("Invalid classified conversation participants");

    mocks.from.mockReturnValue(builder({ data: [], error: null }));
    await expect(
      service.listConversationParticipantsByClassified("classified-1"),
    ).resolves.toEqual([]);
  });
});
