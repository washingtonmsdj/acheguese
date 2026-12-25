import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getProfileById: vi.fn(),
  createOrGetConversation: vi.fn(),
  sendMessage: vi.fn(),
  fetchMessages: vi.fn(),
  reportConversation: vi.fn(),
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfileById: mocks.getProfileById },
}));

vi.mock("@/core/messaging/hooks/useCommunityDirectMessages", () => ({
  useCommunityDirectMessages: () => ({
    createOrGetConversation: mocks.createOrGetConversation,
    sendMessage: mocks.sendMessage,
    fetchMessages: mocks.fetchMessages,
    loadOlderMessages: vi.fn(),
    hasOlderMessages: false,
    isLoadingOlder: false,
    reportConversation: mocks.reportConversation,
    messages: [],
  }),
}));

import { useMessageModal } from "./useMessageModal";
import type { UnifiedPost } from "@/shared/types/posts";

const posts = [
  { id: "post-a", content: "post a", type: "recomendacao", author_profile_id: "user-a" },
] as unknown as UnifiedPost[];
const profile = {
  id: "user-a",
  display_name: "Nome A",
  name: "Nome A",
  avatar_url: null,
  verified: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getProfileById.mockResolvedValue(profile);
  mocks.createOrGetConversation.mockResolvedValue("conv-a");
  mocks.fetchMessages.mockResolvedValue(true);
  mocks.sendMessage.mockResolvedValue(true);
});

describe("useMessageModal falha de abertura visível (onda 323B)", () => {
  it("destinatário não encontrado expõe openError e não abre", async () => {
    mocks.getProfileById.mockResolvedValue(null);
    const { result } = renderHook(() => useMessageModal("me", "community-1"));
    await act(async () => {
      await result.current.handleOpen("post-a", "user-a", posts);
    });
    expect(result.current.isOpen).toBe(false);
    expect(result.current.openError).toMatch(/não foi possível abrir a conversa/i);
  });

  it("criar conversa recusado (null) expõe openError e não abre", async () => {
    mocks.createOrGetConversation.mockResolvedValue(null);
    const { result } = renderHook(() => useMessageModal("me", "community-1"));
    await act(async () => {
      await result.current.handleOpen("post-a", "user-a", posts);
    });
    expect(result.current.isOpen).toBe(false);
    expect(result.current.openError).toMatch(/não foi possível abrir a conversa/i);
  });

  it("histórico que falha ao carregar não abre modal vazio (erro ≠ vazio)", async () => {
    mocks.fetchMessages.mockResolvedValue(false);
    const { result } = renderHook(() => useMessageModal("me", "community-1"));
    await act(async () => {
      await result.current.handleOpen("post-a", "user-a", posts);
    });
    expect(result.current.isOpen).toBe(false);
    expect(result.current.conversationId).toBeNull();
    expect(result.current.openError).toMatch(/não foi possível abrir a conversa/i);
  });

  it("exceção expõe openError; nova tentativa com sucesso limpa e abre", async () => {
    mocks.getProfileById.mockRejectedValueOnce(new Error("rede"));
    const { result } = renderHook(() => useMessageModal("me", "community-1"));
    await act(async () => {
      await result.current.handleOpen("post-a", "user-a", posts);
    });
    expect(result.current.openError).toMatch(/não foi possível abrir a conversa/i);

    await act(async () => {
      await result.current.handleOpen("post-a", "user-a", posts);
    });
    expect(result.current.isOpen).toBe(true);
    expect(result.current.openError).toBeNull();
  });

  it("openError é do dono: troca de conta não exibe o erro da conta anterior", async () => {
    mocks.getProfileById.mockResolvedValue(null);
    const { result, rerender } = renderHook(
      ({ me }: { me: string }) => useMessageModal(me, "community-1"),
      { initialProps: { me: "me-a" } },
    );
    await act(async () => {
      await result.current.handleOpen("post-a", "user-a", posts);
    });
    expect(result.current.openError).not.toBeNull();
    rerender({ me: "me-b" });
    expect(result.current.openError).toBeNull();
  });
});
