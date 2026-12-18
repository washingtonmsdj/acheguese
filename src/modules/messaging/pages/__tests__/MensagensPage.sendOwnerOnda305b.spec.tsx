import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import type { MessagingInboxMessage, MessagingInboxThread } from "@/core/messaging";
import {
  MessagingInboxScreen,
  type MessagingScreenProvider,
} from "../MensagensPage";

const profile = { id: "profile-1", displayName: "Perfil Teste" };

function thread(threadId: string, title: string): MessagingInboxThread {
  return {
    providerId: "business",
    threadId,
    title,
    subtitle: null,
    avatarUrl: null,
    counterpartyProfileId: "company-1",
    lastMessageAt: "2026-12-18T10:00:00.000Z",
    lastMessageText: "Olá",
    unreadCount: 0,
    blockedByMe: false,
    blockedByOther: false,
    closedAt: null,
  };
}

function message(threadId: string, body: string): MessagingInboxMessage {
  return {
    providerId: "business",
    id: `msg-${body}`,
    threadId,
    senderProfileId: "company-1",
    body,
    isRemoved: false,
    createdAt: "2026-12-18T10:05:00.000Z",
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function setup() {
  const send = deferred<MessagingInboxMessage>();
  const realtimeCallbacks = new Map<
    string,
    (message: MessagingInboxMessage) => void
  >();
  const markThreadRead = vi.fn(async () => undefined);
  const provider: MessagingScreenProvider = {
    id: "business",
    label: "Empresas",
    listThreads: vi.fn(async () => ({
      items: [thread("thread-a", "Empresa Alfa"), thread("thread-b", "Empresa Beta")],
      nextCursor: null,
    })),
    listMessagePage: vi.fn(async () => ({ items: [], nextCursor: null })),
    sendMessage: vi.fn(() => send.promise),
    markThreadRead,
    subscribeToThread: vi.fn((threadId, callback) => {
      realtimeCallbacks.set(threadId, callback);
      return { unsubscribe: vi.fn() };
    }),
  };
  render(
    <MemoryRouter initialEntries={["/mensagens/business/thread-a"]}>
      <Routes>
        <Route
          path="/mensagens/:providerId/:threadId"
          element={
            <MessagingInboxScreen providers={[provider]} activeProfile={profile} />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return { send, realtimeCallbacks, markThreadRead, provider };
}

describe("MensagensPage envio/realtime com dono (onda 305B)", () => {
  it("envio em voo numa conversa nao trava o composer de outra", async () => {
    const { send } = setup();
    const composer = await screen.findByLabelText("Mensagem");
    await waitFor(() => expect(composer).not.toBeDisabled());

    fireEvent.change(composer, { target: { value: "oi alfa" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar mensagem" }));
    await waitFor(() => expect(composer).toBeDisabled());

    fireEvent.click(screen.getByText("Empresa Beta"));
    const composerBeta = await screen.findByLabelText("Mensagem");
    await waitFor(() => expect(composerBeta).not.toBeDisabled());
    fireEvent.change(composerBeta, { target: { value: "oi beta" } });
    expect(composerBeta).toHaveValue("oi beta");

    await act(async () => {
      send.resolve(message("thread-a", "oi alfa"));
    });
    // O sucesso da Alfa nao apaga o rascunho da Beta nem a trava.
    expect(screen.getByLabelText("Mensagem")).toHaveValue("oi beta");
    expect(screen.getByLabelText("Mensagem")).not.toBeDisabled();
  });

  it("realtime de outra conversa nao entra na aberta nem marca como lida", async () => {
    const { realtimeCallbacks, markThreadRead } = setup();
    await screen.findByLabelText("Mensagem");
    await waitFor(() => expect(realtimeCallbacks.has("thread-a")).toBe(true));
    await waitFor(() => expect(markThreadRead).toHaveBeenCalledTimes(1));

    act(() => {
      realtimeCallbacks.get("thread-a")!(message("thread-b", "segredo da beta"));
    });
    expect(screen.queryByText("segredo da beta")).not.toBeInTheDocument();
    expect(markThreadRead).toHaveBeenCalledTimes(1);

    act(() => {
      realtimeCallbacks.get("thread-a")!(message("thread-a", "resposta da alfa"));
    });
    await waitFor(() =>
      expect(screen.getAllByText("resposta da alfa").length).toBeGreaterThan(0),
    );
    await waitFor(() => expect(markThreadRead).toHaveBeenCalledTimes(2));
  });

  it("retorno de envio de outra conversa nao e anexado na aberta", async () => {
    const { send } = setup();
    const composer = await screen.findByLabelText("Mensagem");
    await waitFor(() => expect(composer).not.toBeDisabled());

    fireEvent.change(composer, { target: { value: "oi alfa" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar mensagem" }));
    await act(async () => {
      send.resolve(message("thread-b", "mensagem alheia"));
    });

    expect(screen.queryByText("mensagem alheia")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByLabelText("Mensagem")).not.toBeDisabled(),
    );
  });
});
