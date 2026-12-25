import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import MensagensPage from "./CommunityDirectMessagesPage";

// Onda 334B (mensagens): a pagina auto-seleciona a primeira conversa e o
// efeito chamava fetchMessages (que marca a thread como lida) mesmo no
// mobile, onde so a lista esta visivel — abrir a caixa apagava o nao-lido
// da primeira conversa sem o usuario abri-la. Leitura/mark-read so com a
// conversa visivel (desktop ou detalhe mobile aberto); voltar para a lista
// limpa a thread ativa (realtime nao marca lida fora da conversa).

const hookState = vi.hoisted(() => ({
  conversations: [] as unknown[],
  messages: [] as unknown[],
  fetchConversations: vi.fn(async () => undefined),
  fetchMessages: vi.fn(async () => undefined),
  clearActiveThread: vi.fn(() => undefined),
  sendMessage: vi.fn(async () => true),
}));

vi.mock("@/core/location/hooks/usePublicBrowsingCity", () => ({
  usePublicBrowsingCity: () => ({
    active: { city: "salvador", state: "ba" },
  }),
}));

vi.mock("@/core/session", () => ({
  useSessionContext: () => {
    const profile = {
      id: "profile-1",
      profileType: "personal",
      displayName: "Perfil Teste",
      name: "Perfil Teste",
      avatarUrl: "",
    };
    return {
      activeProfile: profile,
      profiles: [profile],
      switchProfile: vi.fn(async () => undefined),
    };
  },
}));

vi.mock("@/core/messaging/hooks/useCommunityDirectMessages", () => ({
  useCommunityDirectMessages: () => hookState,
}));

function thread(name: string) {
  return {
    id: `thread-${name}`,
    other_profile_name: name,
    other_profile_avatar: "",
    last_message_text: "Ola",
    last_message_at: "2026-12-18T10:00:00.000Z",
    unread_count: 2,
    blocked_by_me: false,
    blocked_by_other: false,
    closed_at: null,
    post_title: null,
  };
}

function mockViewport(desktop: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: desktop,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

function renderPage() {
  return render(
    <MemoryRouter>
      <MensagensPage />
    </MemoryRouter>,
  );
}

describe("CommunityDirectMessagesPage — leitura so com conversa visivel (onda 334B)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hookState.conversations = [thread("Ana"), thread("Bia")];
    hookState.messages = [];
  });

  it("mobile: abrir a caixa nao busca/marca lida a primeira conversa", () => {
    mockViewport(false);
    renderPage();
    expect(hookState.fetchMessages).not.toHaveBeenCalled();
  });

  it("mobile: tocar na conversa busca/marca lida; voltar limpa a thread ativa", () => {
    mockViewport(false);
    renderPage();
    const buttons = screen
      .getAllByRole("button")
      .filter((button) => button.textContent?.includes("Bia"));
    fireEvent.click(buttons[0]);
    expect(hookState.fetchMessages).toHaveBeenCalledWith("thread-Bia");

    fireEvent.click(
      screen.getByRole("button", { name: "Voltar para conversas" }),
    );
    expect(hookState.clearActiveThread).toHaveBeenCalled();
  });

  it("desktop: detalhe visivel busca/marca lida a conversa selecionada", () => {
    mockViewport(true);
    renderPage();
    expect(hookState.fetchMessages).toHaveBeenCalledWith("thread-Ana");
  });
});
