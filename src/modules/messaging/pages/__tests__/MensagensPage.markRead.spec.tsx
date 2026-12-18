import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import type {
  MessagingInboxMessage,
  MessagingInboxThread,
} from "@/core/messaging";
import {
  MessagingInboxScreen,
  type MessagingScreenProvider,
} from "../MensagensPage";

const profile = { id: "profile-1", displayName: "Perfil Teste" };

const thread: MessagingInboxThread = {
  providerId: "business",
  threadId: "thread-1",
  title: "Empresa Teste",
  subtitle: null,
  avatarUrl: null,
  counterpartyProfileId: "company-1",
  lastMessageAt: "2026-12-18T10:00:00.000Z",
  lastMessageText: "Olá, tudo bem?",
  unreadCount: 3,
  blockedByMe: false,
  blockedByOther: false,
  closedAt: null,
};

const message: MessagingInboxMessage = {
  providerId: "business",
  id: "message-1",
  threadId: "thread-1",
  senderProfileId: "company-1",
  body: "Olá, tudo bem?",
  isRemoved: false,
  createdAt: "2026-12-18T10:00:00.000Z",
};

function renderScreen(provider: MessagingScreenProvider) {
  return render(
    <MemoryRouter initialEntries={["/mensagens/business/thread-1"]}>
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
}

function fakeProvider(
  overrides: Partial<MessagingScreenProvider> = {},
): MessagingScreenProvider {
  return {
    id: "business",
    label: "Empresas",
    listThreads: vi.fn(async () => ({ items: [{ ...thread }], nextCursor: null })),
    listMessagePage: vi.fn(async () => ({ items: [message], nextCursor: null })),
    sendMessage: vi.fn(async () => message),
    markThreadRead: vi.fn(async () => undefined),
    subscribeToThread: vi.fn(() => ({ unsubscribe: vi.fn() })),
    ...overrides,
  };
}

describe("MensagensPage mark-as-read honesty (onda 284B)", () => {
  it("keeps the opened conversation visible when markThreadRead fails, keeps unread, and retry clears both", async () => {
    const markThreadRead = vi
      .fn<MessagingScreenProvider["markThreadRead"]>()
      .mockRejectedValueOnce(new Error("mark read unavailable"))
      .mockResolvedValue(undefined);
    renderScreen(fakeProvider({ markThreadRead }));

    // The conversation opened: its message is on screen and there is no
    // false "could not open" error.
    expect(
      await screen.findByText(
        "A conversa foi aberta, mas não foi possível marcá-la como lida.",
      ),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Olá, tudo bem?").length).toBeGreaterThan(0);
    expect(
      screen.queryByText("Não foi possível abrir esta conversa."),
    ).not.toBeInTheDocument();
    // No false success: the unread badge survives the failed attempt.
    expect(await screen.findByText("3")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Tentar marcar como lida" }),
    );

    await waitFor(() => {
      expect(
        screen.queryByText(
          "A conversa foi aberta, mas não foi possível marcá-la como lida.",
        ),
      ).not.toBeInTheDocument();
    });
    expect(screen.queryByText("3")).not.toBeInTheDocument();
    expect(markThreadRead).toHaveBeenCalledTimes(2);
  });

  it("clears unread without any error when markThreadRead succeeds on open", async () => {
    const markThreadRead = vi.fn(async () => undefined);
    renderScreen(fakeProvider({ markThreadRead }));

    await waitFor(() => expect(markThreadRead).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.queryByText("3")).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
