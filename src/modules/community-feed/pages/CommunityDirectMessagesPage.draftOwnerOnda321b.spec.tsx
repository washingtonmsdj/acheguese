import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import MensagensPage from "./CommunityDirectMessagesPage";

// Onda 321B (mensagens): o composer da pagina DM comunitaria guardava
// rascunho/envio em estado unico, sem identidade de conversa/perfil, e o
// detalhe era renderizado sem `key`. Trocar de conversa mantinha o texto
// digitado para a anterior no composer da nova (enviar mandava o texto da
// conversa A para a B); envio em voo travava o composer da nova e, ao
// resolver, limpava o rascunho dela.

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
    unread_count: 0,
    closed_at: null,
    post_title: null,
  };
}

function composer(): HTMLInputElement {
  // Mobile e desktop coexistem no DOM; o detalhe desktop (ultimo) e o que
  // permanece montado ao trocar de conversa na lista.
  const inputs = screen.getAllByPlaceholderText(
    "Escreva uma mensagem",
  ) as HTMLInputElement[];
  return inputs[inputs.length - 1];
}

function selectConversation(name: string) {
  const buttons = screen
    .getAllByRole("button")
    .filter((button) => button.textContent?.includes(name));
  fireEvent.click(buttons[0]);
}

describe("CommunityDirectMessagesPage — rascunho com dono (onda 321B)", () => {
  beforeEach(() => {
    hookState.conversations = [thread("Maria"), thread("Joao")];
    hookState.messages = [];
    hookState.sendMessage.mockReset();
    hookState.sendMessage.mockResolvedValue(true);
  });

  it("rascunho nao vaza para outra conversa e volta ao retornar", () => {
    render(
      <MemoryRouter>
        <MensagensPage />
      </MemoryRouter>,
    );

    fireEvent.change(composer(), { target: { value: "segredo para Maria" } });
    selectConversation("Joao");
    expect(composer().value).toBe("");

    selectConversation("Maria");
    expect(composer().value).toBe("segredo para Maria");
  });

  it("envio em voo nao trava nem limpa o rascunho da outra conversa", async () => {
    let resolveSend: (value: boolean) => void = () => undefined;
    hookState.sendMessage.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          resolveSend = resolve;
        }),
    );
    render(
      <MemoryRouter>
        <MensagensPage />
      </MemoryRouter>,
    );

    fireEvent.change(composer(), { target: { value: "oi Maria" } });
    fireEvent.submit(composer().closest("form") as HTMLFormElement);
    expect(hookState.sendMessage).toHaveBeenCalledWith("thread-Maria", "oi Maria");

    selectConversation("Joao");
    expect(composer().value).toBe("");
    fireEvent.change(composer(), { target: { value: "rascunho do Joao" } });
    const sendButton = composer()
      .closest("form")
      ?.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(sendButton.disabled).toBe(false);

    await act(async () => {
      resolveSend(true);
    });
    expect(composer().value).toBe("rascunho do Joao");

    selectConversation("Maria");
    expect(composer().value).toBe("");
  });
});
