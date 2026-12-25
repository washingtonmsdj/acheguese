import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import type { MessagingInboxMessage, MessagingInboxThread } from "@/core/messaging";
import {
  MessagingInboxScreen,
  type MessagingScreenProvider,
} from "../MensagensPage";

const profile = { id: "profile-1", displayName: "Perfil Teste" };

function message(id: string, body: string, createdAt: string): MessagingInboxMessage {
  return {
    providerId: "business",
    id,
    threadId: "thread-1",
    senderProfileId: "other-1",
    body,
    isRemoved: false,
    createdAt,
  };
}

function thread(): MessagingInboxThread {
  return {
    providerId: "business",
    threadId: "thread-1",
    title: "Loja Teste",
    subtitle: "Loja Teste",
    avatarUrl: null,
    counterpartyProfileId: "other-1",
    lastMessageAt: "2026-12-18T12:00:00.000Z",
    lastMessageText: "recente",
    unreadCount: 0,
    blockedByMe: false,
    blockedByOther: false,
    closedAt: null,
  };
}

function makeProvider(
  listMessagePage: MessagingScreenProvider["listMessagePage"],
): MessagingScreenProvider {
  return {
    id: "business",
    label: "Empresas",
    listThreads: vi.fn(async () => ({ items: [thread()], nextCursor: null })),
    listMessagePage,
    sendMessage: vi.fn(async () => message("sent", "ok", "2026-12-18T12:01:00.000Z")),
    markThreadRead: vi.fn(async () => undefined),
    subscribeToThread: vi.fn(() => ({ unsubscribe: () => undefined })),
  };
}

function renderScreen(provider: MessagingScreenProvider) {
  return render(
    <MemoryRouter initialEntries={["/mensagens/business/thread-1"]}>
      <Routes>
        <Route
          path="/mensagens/:providerId/:threadId"
          element={<MessagingInboxScreen providers={[provider]} activeProfile={profile} />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("MensagensPage histórico anterior (onda 342B)", () => {
  it("expõe e carrega mensagens anteriores pelo cursor, sem duplicar", async () => {
    const listMessagePage = vi.fn(async (query: { cursor?: unknown }) =>
      query.cursor
        ? {
            items: [
              message("m0", "antiga", "2026-12-18T10:00:00.000Z"),
              message("m1", "recente-msg", "2026-12-18T12:00:00.000Z"),
            ],
            nextCursor: null,
          }
        : {
            items: [message("m1", "recente-msg", "2026-12-18T12:00:00.000Z")],
            nextCursor: { createdAt: "2026-12-18T12:00:00.000Z", id: "m1" },
          },
    );
    renderScreen(makeProvider(listMessagePage as MessagingScreenProvider["listMessagePage"]));

    const button = await screen.findByRole("button", { name: /mensagens anteriores/i });
    fireEvent.click(button);

    expect(await screen.findByText("antiga")).toBeTruthy();
    expect(screen.getAllByText("recente-msg")).toHaveLength(1);
    expect(listMessagePage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        profileId: "profile-1",
        threadId: "thread-1",
        cursor: { createdAt: "2026-12-18T12:00:00.000Z", id: "m1" },
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /mensagens anteriores/i })).toBeNull(),
    );
  });

  it("erro ao carregar anteriores mantém a conversa e permite tentar de novo", async () => {
    let olderAttempts = 0;
    const listMessagePage = vi.fn(async (query: { cursor?: unknown }) => {
      if (!query.cursor) {
        return {
          items: [message("m1", "recente-msg", "2026-12-18T12:00:00.000Z")],
          nextCursor: { createdAt: "2026-12-18T12:00:00.000Z", id: "m1" },
        };
      }
      olderAttempts += 1;
      if (olderAttempts === 1) throw new Error("falha de rede");
      return {
        items: [message("m0", "antiga", "2026-12-18T10:00:00.000Z")],
        nextCursor: null,
      };
    });
    renderScreen(makeProvider(listMessagePage as MessagingScreenProvider["listMessagePage"]));

    fireEvent.click(await screen.findByRole("button", { name: /mensagens anteriores/i }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("recente-msg")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /mensagens anteriores/i }));
    expect(await screen.findByText("antiga")).toBeTruthy();
  });

  it("sem cursor não mostra botão de anteriores", async () => {
    const listMessagePage = vi.fn(async () => ({
      items: [message("m1", "recente-msg", "2026-12-18T12:00:00.000Z")],
      nextCursor: null,
    }));
    renderScreen(makeProvider(listMessagePage as MessagingScreenProvider["listMessagePage"]));

    expect(await screen.findByText("recente-msg")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /mensagens anteriores/i })).toBeNull();
  });
});
