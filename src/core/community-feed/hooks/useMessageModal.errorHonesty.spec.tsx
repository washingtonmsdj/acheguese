import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getProfileById = vi.fn();
const createOrGetConversation = vi.fn();
const fetchMessages = vi.fn();
const reportConversation = vi.fn();
const toastError = vi.fn();

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfileById: (...args: unknown[]) => getProfileById(...args) },
}));

vi.mock("@/core/messaging/hooks/useCommunityDirectMessages", () => ({
  useCommunityDirectMessages: () => ({
    createOrGetConversation: (...args: unknown[]) => createOrGetConversation(...args),
    sendMessage: vi.fn(),
    fetchMessages: (...args: unknown[]) => fetchMessages(...args),
    loadOlderMessages: vi.fn(),
    hasOlderMessages: false,
    isLoadingOlder: false,
    reportConversation: (...args: unknown[]) => reportConversation(...args),
    messages: [],
  }),
}));

vi.mock("sonner", () => ({
  toast: { error: (...args: unknown[]) => toastError(...args) },
}));

import { useMessageModal } from "@/core/community-feed/hooks/useMessageModal";
import type { UnifiedPost } from "@/shared/types/posts";

const post = {
  id: "post-1",
  content: "Olá, vizinho",
  type: "discussao",
  images: [],
  author_profile_id: "profile-2",
} as unknown as UnifiedPost;

const profile = {
  id: "profile-2",
  display_name: "Vizinha",
  name: "Vizinha",
  avatar_url: null,
  verified: false,
};

describe("useMessageModal — erro nunca silencioso (onda 293B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getProfileById.mockResolvedValue(profile);
    createOrGetConversation.mockResolvedValue("conv-1");
    fetchMessages.mockResolvedValue(true);
    reportConversation.mockResolvedValue(true);
  });

  it("abre o modal no sucesso, sem toast de erro", async () => {
    const { result } = renderHook(() => useMessageModal("profile-1", "community-1"));
    await act(async () => {
      await result.current.handleOpen("post-1", "profile-2", [post]);
    });
    expect(result.current.isOpen).toBe(true);
    expect(toastError).not.toHaveBeenCalled();
  });

  it("perfil do destinatário não encontrado avisa o usuário e não abre", async () => {
    getProfileById.mockResolvedValue(null);
    const { result } = renderHook(() => useMessageModal("profile-1", "community-1"));
    await act(async () => {
      await result.current.handleOpen("post-1", "profile-2", [post]);
    });
    expect(result.current.isOpen).toBe(false);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("falha ao criar/obter conversa avisa o usuário e não abre", async () => {
    createOrGetConversation.mockResolvedValue(null);
    const { result } = renderHook(() => useMessageModal("profile-1", "community-1"));
    await act(async () => {
      await result.current.handleOpen("post-1", "profile-2", [post]);
    });
    expect(result.current.isOpen).toBe(false);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("exceção ao abrir conversa avisa o usuário e não abre", async () => {
    getProfileById.mockRejectedValue(new Error("network down"));
    const { result } = renderHook(() => useMessageModal("profile-1", "community-1"));
    await act(async () => {
      await result.current.handleOpen("post-1", "profile-2", [post]);
    });
    expect(result.current.isOpen).toBe(false);
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("denúncia que falha avisa e mantém o modal aberto; sucesso fecha", async () => {
    const { result } = renderHook(() => useMessageModal("profile-1", "community-1"));
    await act(async () => {
      await result.current.handleOpen("post-1", "profile-2", [post]);
    });
    expect(result.current.isOpen).toBe(true);

    reportConversation.mockResolvedValue(false);
    await act(async () => {
      await result.current.handleReport();
    });
    expect(result.current.isOpen).toBe(true);
    expect(toastError).toHaveBeenCalledTimes(1);

    reportConversation.mockResolvedValue(true);
    await act(async () => {
      await result.current.handleReport();
    });
    expect(result.current.isOpen).toBe(false);
    expect(toastError).toHaveBeenCalledTimes(1);
  });
});
