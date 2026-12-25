import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import MensagensPage from "./CommunityDirectMessagesPage";

// Onda 329B (mensagens): o preview da thread traz blocked_by_me /
// blocked_by_other / closed_at, mas a pagina descartava os bloqueios no
// mapeamento e passava canSend=Boolean(conversa) — conversa bloqueada ou
// encerrada abria com composer habilitado, sem aviso, e o envio recusado
// pelo servidor falhava em silencio. A inbox de empresas ja trava e avisa.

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

function thread(name: string, overrides: Record<string, unknown> = {}) {
  return {
    id: `thread-${name}`,
    other_profile_name: name,
    other_profile_avatar: "",
    last_message_text: "Ola",
    last_message_at: "2026-12-18T10:00:00.000Z",
    unread_count: 0,
    blocked_by_me: false,
    blocked_by_other: false,
    closed_at: null,
    post_title: null,
    ...overrides,
  };
}

function composer(): HTMLInputElement {
  const inputs = screen.getAllByPlaceholderText(
    "Escreva uma mensagem",
  ) as HTMLInputElement[];
  return inputs[inputs.length - 1];
}

function sendButton(): HTMLButtonElement {
  return composer()
    .closest("form")
    ?.querySelector('button[type="submit"]') as HTMLButtonElement;
}

function selectConversation(name: string) {
  const buttons = screen
    .getAllByRole("button")
    .filter((button) => button.textContent?.includes(name));
  fireEvent.click(buttons[0]);
}

describe("CommunityDirectMessagesPage — bloqueio/encerrada (onda 329B)", () => {
  beforeEach(() => {
    hookState.messages = [];
    hookState.sendMessage.mockReset();
    hookState.sendMessage.mockResolvedValue(true);
  });

  it("conversa bloqueada por mim trava o composer e avisa", () => {
    hookState.conversations = [thread("Maria", { blocked_by_me: true })];
    render(
      <MemoryRouter>
        <MensagensPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByText("O envio está indisponível nesta conversa por bloqueio."),
    ).toBeTruthy();
    expect(composer().disabled).toBe(true);
    expect(sendButton().disabled).toBe(true);
  });

  it("conversa encerrada trava o composer e avisa; aberta segue enviavel", () => {
    hookState.conversations = [
      thread("Maria", { closed_at: "2026-12-17T10:00:00.000Z" }),
      thread("Joao"),
    ];
    render(
      <MemoryRouter>
        <MensagensPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("Esta conversa está encerrada.")).toBeTruthy();
    expect(composer().disabled).toBe(true);

    selectConversation("Joao");
    expect(screen.queryByText("Esta conversa está encerrada.")).toBeNull();
    expect(composer().disabled).toBe(false);
    fireEvent.change(composer(), { target: { value: "oi Joao" } });
    expect(sendButton().disabled).toBe(false);
  });

  it("bloqueio pelo outro lado tambem trava o composer", () => {
    hookState.conversations = [thread("Maria", { blocked_by_other: true })];
    render(
      <MemoryRouter>
        <MensagensPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByText("O envio está indisponível nesta conversa por bloqueio."),
    ).toBeTruthy();
    expect(composer().disabled).toBe(true);
  });
});
