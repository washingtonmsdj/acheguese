import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import MensagensPage from "./CommunityDirectMessagesPage";

// Onda 306B (mensagens): a pagina DM comunitaria ignorava `error`/`isLoading`
// do hook. Falha de leitura e carregamento viravam "Voce ainda nao tem
// conversas nesta caixa" (erro = vazio), e busca/filtro sem resultado dizia o
// mesmo, como se a caixa estivesse vazia.

const hookState = vi.hoisted(() => ({
  conversations: [] as unknown[],
  messages: [] as unknown[],
  isLoading: false,
  error: null as string | null,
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
    unread_count: 0,
    closed_at: null,
    post_title: null,
  };
}

function renderPage() {
  return render(
    <MemoryRouter>
      <MensagensPage />
    </MemoryRouter>,
  );
}

describe("CommunityDirectMessagesPage — erro nao e vazio (onda 306B)", () => {
  beforeEach(() => {
    hookState.conversations = [];
    hookState.messages = [];
    hookState.isLoading = false;
    hookState.error = null;
    hookState.fetchConversations.mockClear();
    hookState.fetchMessages.mockClear();
  });

  it("erro de leitura mostra alerta com retry, nao caixa vazia", () => {
    hookState.error = "Erro ao buscar conversas: rede indisponivel";
    renderPage();

    expect(
      screen.getAllByText(/Erro ao buscar conversas/).length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryAllByText("Você ainda não tem conversas nesta caixa."),
    ).toHaveLength(0);

    fireEvent.click(screen.getAllByRole("button", { name: "Tentar novamente" })[0]);
    expect(hookState.fetchConversations).toHaveBeenCalled();
  });

  it("carregando nao afirma caixa vazia", () => {
    hookState.isLoading = true;
    renderPage();

    expect(screen.getAllByText(/Carregando conversas/).length).toBeGreaterThan(0);
    expect(
      screen.queryAllByText("Você ainda não tem conversas nesta caixa."),
    ).toHaveLength(0);
  });

  it("busca sem resultado nao afirma caixa vazia", () => {
    hookState.conversations = [thread("Maria")];
    renderPage();

    fireEvent.change(screen.getAllByPlaceholderText("Buscar pessoa ou mensagem")[0], {
      target: { value: "zzz-sem-match" },
    });

    expect(
      screen.getAllByText(/Nenhuma conversa corresponde/).length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryAllByText("Você ainda não tem conversas nesta caixa."),
    ).toHaveLength(0);
  });

  it("caixa legitimamente vazia continua dizendo que esta vazia", () => {
    renderPage();

    expect(
      screen.getAllByText("Você ainda não tem conversas nesta caixa.").length,
    ).toBeGreaterThan(0);
  });
});
