import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Onda 322B: as ações do modal de DM falhavam em silêncio. Envio recusado
// (false) ou lançado só mantinha o rascunho e reabilitava o botão, sem
// nenhum aviso; denunciar e carregar anteriores idem — o usuário não tinha
// como saber que nada aconteceu (sucesso falso por omissão).

vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: { id: "me-1" } }),
}));
vi.mock("@/core/media", () => ({
  resolveMediaAssetSource: () => null,
}));

import { DirectMessageModal } from "./DirectMessageModal";

function props(recipientProfileId: string, name: string) {
  return {
    isOpen: true,
    onClose: vi.fn(),
    postContext: {
      id: `post-${recipientProfileId}`,
      title: "Post",
      type: "recomendacao" as const,
    },
    recipientProfile: {
      id: recipientProfileId,
      displayName: name,
      avatarUrl: null,
      verified: false,
    },
    currentProfileId: "me-1",
    initialMessages: [],
  };
}

describe("falha das ações do modal de DM é visível (onda 322b)", () => {
  it("envio recusado (false) mostra alerta, mantém o rascunho e o erro não vaza para outra conversa", async () => {
    const onSendMessage = vi.fn(async () => false);
    const { rerender } = render(
      <DirectMessageModal {...props("ana", "Ana")} onSendMessage={onSendMessage} />,
    );
    fireEvent.change(screen.getByLabelText("Mensagem"), {
      target: { value: "oi Ana" },
    });
    fireEvent.click(screen.getByLabelText("Enviar mensagem"));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/não foi possível enviar/i);
    expect(screen.getByLabelText("Mensagem")).toHaveValue("oi Ana");

    // Trocar de conversa sem desmontar não mostra o erro da anterior.
    rerender(
      <DirectMessageModal {...props("beto", "Beto")} onSendMessage={onSendMessage} />,
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("envio que lança mostra alerta; sucesso seguinte limpa o erro e o rascunho", async () => {
    const onSendMessage = vi
      .fn()
      .mockRejectedValueOnce(new Error("rede"))
      .mockResolvedValueOnce(true);
    render(
      <DirectMessageModal {...props("ana", "Ana")} onSendMessage={onSendMessage} />,
    );
    fireEvent.change(screen.getByLabelText("Mensagem"), {
      target: { value: "oi Ana" },
    });
    fireEvent.click(screen.getByLabelText("Enviar mensagem"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /não foi possível enviar/i,
    );

    fireEvent.click(screen.getByLabelText("Enviar mensagem"));
    await waitFor(() =>
      expect(screen.getByLabelText("Mensagem")).toHaveValue(""),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("carregar anteriores recusado (false) mostra alerta em vez de silêncio", async () => {
    const onLoadOlderMessages = vi.fn(async () => false);
    render(
      <DirectMessageModal
        {...props("ana", "Ana")}
        onSendMessage={vi.fn()}
        onLoadOlderMessages={onLoadOlderMessages}
        hasOlderMessages
      />,
    );
    fireEvent.click(screen.getByText("Ver mensagens anteriores"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /não foi possível carregar/i,
    );
  });
});
