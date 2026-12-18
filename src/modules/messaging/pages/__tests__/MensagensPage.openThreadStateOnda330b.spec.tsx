import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import type { MessagingInboxThread } from "@/core/messaging";
import {
  MessagingInboxScreen,
  type MessagingScreenProvider,
} from "../MensagensPage";

// Onda 330B (mensagens): o estado da conversa aberta (bloqueio/encerramento,
// titulo) vinha so da lista filtrada da inbox. Buscar um termo que exclui a
// conversa aberta — ou abrir por link direto uma conversa fora da pagina de
// 40 da lista — zerava esse estado: o aviso de bloqueio sumia, o composer
// reabilitava (fail-open) e o cabecalho virava "Conversa". A busca nao pode
// apagar o estado ja confirmado da conversa aberta, e estado desconhecido
// nao pode habilitar envio.

const profile = { id: "profile-1", displayName: "Perfil Teste" };

function thread(
  overrides: Partial<MessagingInboxThread> = {},
): MessagingInboxThread {
  return {
    providerId: "business",
    threadId: "thread-alfa",
    title: "Empresa Alfa",
    subtitle: null,
    avatarUrl: null,
    counterpartyProfileId: "company-1",
    lastMessageAt: "2026-12-18T10:00:00.000Z",
    lastMessageText: "Ola",
    unreadCount: 0,
    blockedByMe: false,
    blockedByOther: false,
    closedAt: null,
    ...overrides,
  };
}

function setup(inboxThreads: MessagingInboxThread[]) {
  const sendMessage = vi.fn(async () => {
    throw new Error("not used");
  });
  const provider: MessagingScreenProvider = {
    id: "business",
    label: "Empresas",
    listThreads: vi.fn(async ({ search }: { search?: string }) => ({
      items: search ? [] : inboxThreads,
      nextCursor: null,
    })) as MessagingScreenProvider["listThreads"],
    listMessagePage: vi.fn(async () => ({ items: [], nextCursor: null })),
    sendMessage: sendMessage as MessagingScreenProvider["sendMessage"],
    markThreadRead: vi.fn(async () => undefined),
    subscribeToThread: vi.fn(() => ({ unsubscribe: vi.fn() })),
  };
  render(
    <MemoryRouter initialEntries={["/mensagens/business/thread-alfa"]}>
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
  return { sendMessage };
}

async function searchExcludingOpenThread() {
  fireEvent.change(screen.getByPlaceholderText("Buscar conversa"), {
    target: { value: "zzz-sem-resultado" },
  });
  await screen.findByText("Nenhuma conversa corresponde à sua busca.");
}

describe("MensagensPage conversa aberta fora da lista (onda 330B)", () => {
  it("busca que exclui conversa bloqueada nao reabilita o composer nem apaga o aviso", async () => {
    setup([thread({ blockedByOther: true })]);

    expect(
      await screen.findByText(
        "O envio está indisponível nesta conversa por bloqueio.",
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText("Mensagem")).toHaveProperty("disabled", true);

    await searchExcludingOpenThread();

    expect(
      screen.getByText("O envio está indisponível nesta conversa por bloqueio."),
    ).toBeTruthy();
    expect(screen.getByLabelText("Mensagem")).toHaveProperty("disabled", true);
    expect(screen.getByRole("heading", { name: "Empresa Alfa" })).toBeTruthy();
  });

  it("conversa aberta fora da lista (link direto) nao habilita envio sem estado confirmado", async () => {
    const { sendMessage } = setup([
      thread({ threadId: "thread-outra", title: "Empresa Beta" }),
    ]);

    await screen.findByRole("button", { name: /Empresa Beta/ });

    await waitFor(() => {
      expect(screen.getByLabelText("Mensagem")).toHaveProperty(
        "disabled",
        true,
      );
    });
    expect(
      screen.getByText(/Não foi possível confirmar o estado desta conversa/),
    ).toBeTruthy();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("busca que exclui conversa aberta liberada mantem titulo e composer utilizavel", async () => {
    setup([thread()]);

    expect(
      await screen.findByRole("heading", { name: "Empresa Alfa" }),
    ).toBeTruthy();

    await searchExcludingOpenThread();

    expect(screen.getByRole("heading", { name: "Empresa Alfa" })).toBeTruthy();
    const composer = screen.getByLabelText("Mensagem");
    expect(composer).toHaveProperty("disabled", false);
    fireEvent.change(composer, { target: { value: "Ainda consigo escrever" } });
    expect(composer).toHaveProperty("value", "Ainda consigo escrever");
  });
});
