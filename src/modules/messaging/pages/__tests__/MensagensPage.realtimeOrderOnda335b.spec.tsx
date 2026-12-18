import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import type { MessagingInboxMessage, MessagingInboxThread } from "@/core/messaging";
import {
  MessagingInboxScreen,
  type MessagingScreenProvider,
} from "../MensagensPage";

const profile = { id: "profile-1", displayName: "Perfil Teste" };

function thread(
  threadId: string,
  title: string,
  lastMessageAt: string,
  lastMessageText: string,
): MessagingInboxThread {
  return {
    providerId: "business",
    threadId,
    title,
    subtitle: null,
    avatarUrl: null,
    counterpartyProfileId: "company-1",
    lastMessageAt,
    lastMessageText,
    unreadCount: 0,
    blockedByMe: false,
    blockedByOther: false,
    closedAt: null,
  };
}

function message(
  id: string,
  body: string,
  createdAt: string,
  isRemoved = false,
): MessagingInboxMessage {
  return {
    providerId: "business",
    id,
    threadId: "thread-a",
    senderProfileId: "company-1",
    body,
    isRemoved,
    createdAt,
  };
}

function setup() {
  const realtimeCallbacks = new Map<
    string,
    (message: MessagingInboxMessage) => void
  >();
  const provider: MessagingScreenProvider = {
    id: "business",
    label: "Empresas",
    listThreads: vi.fn(async () => ({
      items: [
        thread(
          "thread-a",
          "Empresa Alfa",
          "2026-12-18T10:10:00.000Z",
          "mais recente",
        ),
        thread(
          "thread-b",
          "Empresa Beta",
          "2026-12-18T10:05:00.000Z",
          "beta recente",
        ),
      ],
      nextCursor: null,
    })),
    listMessagePage: vi.fn(async () => ({
      items: [
        message("msg-1", "primeira", "2026-12-18T10:00:00.000Z"),
        message("msg-2", "mais recente", "2026-12-18T10:10:00.000Z"),
      ],
      nextCursor: null,
    })),
    sendMessage: vi.fn(async () => {
      throw new Error("not used");
    }),
    markThreadRead: vi.fn(async () => undefined),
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
  return { realtimeCallbacks };
}

async function ready() {
  const { realtimeCallbacks } = setup();
  await screen.findByLabelText("Mensagem");
  await waitFor(() => expect(realtimeCallbacks.has("thread-a")).toBe(true));
  await screen.findByText("primeira");
  return realtimeCallbacks.get("thread-a")!;
}

describe("MensagensPage realtime em ordem (onda 335B)", () => {
  it("evento atrasado entra na posicao cronologica e nao regride o preview", async () => {
    const emit = await ready();

    act(() => {
      emit(message("msg-0", "atrasada", "2026-12-18T09:50:00.000Z"));
    });

    const log = screen.getByRole("log", { name: "Histórico da conversa" });
    await waitFor(() => expect(log.textContent).toContain("atrasada"));
    expect(log.textContent!.indexOf("atrasada")).toBeLessThan(
      log.textContent!.indexOf("primeira"),
    );
    // Preview e ordem da inbox seguem na mensagem mais recente (10:10),
    // nao regredem para o evento atrasado (09:50).
    expect(screen.getAllByText("mais recente").length).toBeGreaterThan(1);
    expect(screen.getAllByText("Empresa Alfa")[0].compareDocumentPosition(
      screen.getAllByText("Empresa Beta")[0],
    ) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("mensagem removida nao vaza o corpo no preview da lista", async () => {
    const emit = await ready();

    act(() => {
      emit(
        message(
          "msg-3",
          "segredo removido",
          "2026-12-18T10:20:00.000Z",
          true,
        ),
      );
    });

    await waitFor(() =>
      expect(screen.getAllByText("Mensagem removida").length).toBeGreaterThan(1),
    );
    expect(screen.queryByText("segredo removido")).not.toBeInTheDocument();
  });

  it("evento novo normal continua atualizando preview e fim da conversa", async () => {
    const emit = await ready();

    act(() => {
      emit(message("msg-4", "novidade", "2026-12-18T10:20:00.000Z"));
    });

    await waitFor(() =>
      expect(screen.getAllByText("novidade").length).toBeGreaterThan(1),
    );
    const log = screen.getByRole("log", { name: "Histórico da conversa" });
    expect(log.textContent!.indexOf("mais recente")).toBeLessThan(
      log.textContent!.indexOf("novidade"),
    );
  });
});
