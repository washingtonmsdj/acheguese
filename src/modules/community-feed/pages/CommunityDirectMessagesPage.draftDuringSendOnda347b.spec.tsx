import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import MensagensPage from "./CommunityDirectMessagesPage";

// Onda 347B (mensagens): o composer do DM comunitario continua editavel
// enquanto o envio esta em voo (so o botao trava), mas o sucesso fazia
// setDraft("") incondicional — o texto da proxima mensagem, digitado
// durante o envio, era apagado em silencio. O sucesso so pode limpar o
// rascunho se ele ainda for exatamente o que foi enviado.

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

function composer(): HTMLInputElement {
  const inputs = screen.getAllByPlaceholderText(
    "Escreva uma mensagem",
  ) as HTMLInputElement[];
  return inputs[inputs.length - 1];
}

describe("CommunityDirectMessagesPage — rascunho durante envio (onda 347B)", () => {
  beforeEach(() => {
    hookState.conversations = [
      {
        id: "thread-Maria",
        other_profile_name: "Maria",
        other_profile_avatar: "",
        last_message_text: "Ola",
        last_message_at: "2026-12-18T10:00:00.000Z",
        unread_count: 0,
        closed_at: null,
        post_title: null,
      },
    ];
    hookState.messages = [];
    hookState.sendMessage.mockReset();
  });

  it("sucesso nao apaga texto digitado durante o envio", async () => {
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

    fireEvent.change(composer(), { target: { value: "primeira" } });
    fireEvent.submit(composer().closest("form") as HTMLFormElement);
    expect(hookState.sendMessage).toHaveBeenCalledWith(
      "thread-Maria",
      "primeira",
    );

    // Composer segue editavel em voo: usuario ja digita a proxima.
    fireEvent.change(composer(), { target: { value: "segunda mensagem" } });

    await act(async () => {
      resolveSend(true);
    });
    expect(composer().value).toBe("segunda mensagem");
  });

  it("sucesso limpa o rascunho quando nada foi editado durante o envio", async () => {
    hookState.sendMessage.mockResolvedValue(true);
    render(
      <MemoryRouter>
        <MensagensPage />
      </MemoryRouter>,
    );

    fireEvent.change(composer(), { target: { value: "oi Maria" } });
    await act(async () => {
      fireEvent.submit(composer().closest("form") as HTMLFormElement);
    });
    expect(composer().value).toBe("");
  });
});
