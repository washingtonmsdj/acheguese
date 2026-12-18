import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Onda 315B: o rascunho do modal de DM era estado único, sem dono/conversa.
// Trocar de destinatário/conversa sem desmontar carregava o texto digitado
// para a outra pessoa; envio em voo travava e, ao resolver, limpava o
// rascunho da conversa nova.

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: { id: "me-1" } }),
}));
vi.mock("@/core/media", () => ({
  resolveMediaAssetSource: () => null,
}));

import { DirectMessageModal } from "./DirectMessageModal";

function props(conversationId: string, recipientProfileId: string, name: string) {
  return {
    isOpen: true,
    onClose: vi.fn(),
    conversationId,
    postContext: { id: `post-${conversationId}`, title: "Post", type: "recomendacao" as const },
    recipientProfile: { id: recipientProfileId, displayName: name, avatarUrl: null, verified: false },
    currentProfileId: "me-1",
    initialMessages: [],
  };
}

describe("rascunho do modal de DM amarrado à conversa (onda 315b)", () => {
  it("trocar de conversa não carrega o rascunho; voltar restaura o da própria conversa", () => {
    const { rerender } = render(
      <DirectMessageModal {...props("conv-a", "ana", "Ana")} onSendMessage={vi.fn()} />,
    );
    fireEvent.change(screen.getByLabelText("Mensagem"), {
      target: { value: "segredo para a Ana" },
    });

    rerender(
      <DirectMessageModal {...props("conv-b", "beto", "Beto")} onSendMessage={vi.fn()} />,
    );
    expect(screen.getByLabelText("Mensagem")).toHaveValue("");

    rerender(
      <DirectMessageModal {...props("conv-a", "ana", "Ana")} onSendMessage={vi.fn()} />,
    );
    expect(screen.getByLabelText("Mensagem")).toHaveValue("segredo para a Ana");
  });

  it("envio em voo não trava a outra conversa nem limpa o rascunho dela ao resolver", async () => {
    let resolveSend: (value: boolean) => void = () => undefined;
    const onSendMessage = vi.fn(
      () => new Promise<boolean>((resolve) => { resolveSend = resolve; }),
    );
    const { rerender } = render(
      <DirectMessageModal {...props("conv-a", "ana", "Ana")} onSendMessage={onSendMessage} />,
    );
    fireEvent.change(screen.getByLabelText("Mensagem"), {
      target: { value: "oi Ana" },
    });
    fireEvent.click(screen.getByLabelText("Enviar mensagem"));

    rerender(
      <DirectMessageModal {...props("conv-b", "beto", "Beto")} onSendMessage={onSendMessage} />,
    );
    const inputB = screen.getByLabelText("Mensagem");
    expect(inputB).not.toBeDisabled();
    fireEvent.change(inputB, { target: { value: "rascunho do Beto" } });

    resolveSend(true);
    await waitFor(() => expect(onSendMessage).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText("Mensagem")).toHaveValue("rascunho do Beto");

    rerender(
      <DirectMessageModal {...props("conv-a", "ana", "Ana")} onSendMessage={onSendMessage} />,
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Mensagem")).toHaveValue(""),
    );
  });
});
