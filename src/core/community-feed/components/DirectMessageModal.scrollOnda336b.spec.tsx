import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Onda 336B: o modal de DM rolava para o fim a cada mudança de
// `messages.length` — carregar mensagens anteriores (prepend) jogava o
// usuário de volta ao fim, anulando o "Ver mensagens anteriores", e
// mensagem nova chegando enquanto ele lia o histórico arrancava a leitura.
// Reabrir a mesma conversa com o mesmo nº de mensagens nem rolava.

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: { id: "me-1" } }),
}));
vi.mock("@/core/media", () => ({
  resolveMediaAssetSource: () => null,
}));

import { DirectMessageModal } from "./DirectMessageModal";

function message(id: string, minute: number, sender = "ana") {
  return {
    id,
    thread_id: "thread-1",
    sender_profile_id: sender,
    body: `texto-${id}`,
    is_removed: false,
    created_at: `2026-12-18T10:${String(minute).padStart(2, "0")}:00.000Z`,
  };
}

function props(messages: ReturnType<typeof message>[], isOpen = true) {
  return {
    isOpen,
    onClose: vi.fn(),
    postContext: { id: "post-ana", title: "Post", type: "recomendacao" as const },
    recipientProfile: {
      id: "ana",
      displayName: "Ana",
      avatarUrl: null,
      verified: false,
    },
    currentProfileId: "me-1",
    initialMessages: messages,
    hasOlderMessages: true,
  };
}

function scrollContainer() {
  const container = screen
    .getAllByText(/texto-/)[0]
    .closest(".overflow-y-auto") as HTMLElement;
  expect(container).not.toBeNull();
  return container;
}

describe("rolagem do modal de DM amarrada à leitura (onda 336b)", () => {
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
      configurable: true,
      get: () => 1000,
    });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get: () => 200,
    });
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    // @ts-expect-error restaura o jsdom
    delete HTMLElement.prototype.scrollHeight;
    // @ts-expect-error restaura o jsdom
    delete HTMLElement.prototype.clientHeight;
  });

  it("carregar anteriores (prepend) não arrasta para o fim", () => {
    const { rerender } = render(
      <DirectMessageModal {...props([message("m2", 2), message("m3", 3)])} />,
    );
    const container = scrollContainer();
    container.scrollTop = 300;
    fireEvent.scroll(container);
    vi.mocked(HTMLElement.prototype.scrollIntoView).mockClear();

    rerender(
      <DirectMessageModal
        {...props([message("m1", 1), message("m2", 2), message("m3", 3)])}
      />,
    );

    expect(container.scrollTop).toBe(300);
    expect(HTMLElement.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it("mensagem nova do outro lado não arranca quem lê o histórico; perto do fim acompanha", () => {
    const { rerender } = render(
      <DirectMessageModal {...props([message("m2", 2), message("m3", 3)])} />,
    );
    const container = scrollContainer();
    container.scrollTop = 300;
    fireEvent.scroll(container);

    rerender(
      <DirectMessageModal
        {...props([message("m2", 2), message("m3", 3), message("m4", 4)])}
      />,
    );
    expect(container.scrollTop).toBe(300);

    container.scrollTop = 790;
    fireEvent.scroll(container);
    rerender(
      <DirectMessageModal
        {...props([
          message("m2", 2),
          message("m3", 3),
          message("m4", 4),
          message("m5", 5),
        ])}
      />,
    );
    expect(container.scrollTop).toBe(1000);
  });

  it("mensagem própria nova mostra o fim mesmo longe dele; reabrir a conversa idem", () => {
    const base = [message("m2", 2), message("m3", 3)];
    const { rerender } = render(<DirectMessageModal {...props(base)} />);
    const container = scrollContainer();
    container.scrollTop = 300;
    fireEvent.scroll(container);

    const withMine = [...base, message("m4", 4, "me-1")];
    rerender(<DirectMessageModal {...props(withMine)} />);
    expect(container.scrollTop).toBe(1000);

    rerender(<DirectMessageModal {...props(withMine, false)} />);
    rerender(<DirectMessageModal {...props(withMine, true)} />);
    expect(scrollContainer().scrollTop).toBe(1000);
  });
});
