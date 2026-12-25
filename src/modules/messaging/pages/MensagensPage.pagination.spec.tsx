import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import type {
  MessagingInboxMessage,
  MessagingInboxThread,
} from "@/core/messaging";
import {
  MessagingInboxScreen,
  type MessagingScreenProvider,
} from "./MensagensPage";
import {
  mergeOlderMessagePage,
  mergeThreadPage,
} from "./mensagensPagination";

const profile = { id: "profile-1", displayName: "Pessoa Teste" };

function thread(id: string, day: string): MessagingInboxThread {
  return {
    providerId: "business",
    threadId: id,
    title: `Conversa ${id}`,
    subtitle: null,
    avatarUrl: null,
    counterpartyProfileId: `person-${id}`,
    lastMessageAt: `2026-12-${day}T10:00:00.000Z`,
    lastMessageText: `última ${id}`,
    unreadCount: 0,
    blockedByMe: false,
    blockedByOther: false,
    closedAt: null,
  };
}

function message(id: string, minute: string): MessagingInboxMessage {
  return {
    providerId: "business",
    id,
    threadId: "t-2",
    senderProfileId: "person-t-2",
    body: `mensagem ${id}`,
    isRemoved: false,
    createdAt: `2026-12-10T10:${minute}:00.000Z`,
  };
}

function provider(
  overrides: Partial<MessagingScreenProvider>,
): MessagingScreenProvider {
  return {
    id: "business",
    label: "Empresas",
    listThreads: vi.fn(async () => ({ items: [], nextCursor: null })),
    listMessagePage: vi.fn(async () => ({ items: [], nextCursor: null })),
    sendMessage: vi.fn(async () => message("sent", "59")),
    markThreadRead: vi.fn(async () => undefined),
    subscribeToThread: vi.fn(() => ({ unsubscribe: vi.fn() })),
    ...overrides,
  };
}

function renderScreen(
  screenProvider: MessagingScreenProvider,
  initialEntry = "/mensagens",
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/mensagens"
          element={
            <MessagingInboxScreen
              providers={[screenProvider]}
              activeProfile={profile}
            />
          }
        />
        <Route
          path="/mensagens/:providerId/:threadId"
          element={
            <MessagingInboxScreen
              providers={[screenProvider]}
              activeProfile={profile}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("mensagensPagination merges", () => {
  it("dedupes threads across pages and keeps the on-screen copy", () => {
    const current = [{ ...thread("t-1", "10"), unreadCount: 3 }];
    const merged = mergeThreadPage(current, [
      thread("t-1", "10"),
      thread("t-0", "09"),
    ]);
    expect(merged.map((item) => item.threadId)).toEqual(["t-1", "t-0"]);
    expect(merged[0].unreadCount).toBe(3);
  });

  it("prepends older messages chronologically without duplicates", () => {
    const merged = mergeOlderMessagePage(
      [message("m-2", "02"), message("m-3", "03")],
      [message("m-1", "01"), message("m-2", "02")],
    );
    expect(merged.map((item) => item.id)).toEqual(["m-1", "m-2", "m-3"]);
  });
});

describe("MessagingInboxScreen cursor pagination (onda 279)", () => {
  it("loads older threads by cursor; a page error keeps the list and retries the same cursor", async () => {
    const cursor = { lastMessageAt: "2026-12-10T10:00:00.000Z", id: "t-1" };
    const listThreads = vi
      .fn<MessagingScreenProvider["listThreads"]>()
      .mockResolvedValueOnce({
        items: [thread("t-2", "11"), thread("t-1", "10")],
        nextCursor: cursor,
      })
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({
        items: [thread("t-1", "10"), thread("t-0", "09")],
        nextCursor: null,
      });
    renderScreen(provider({ listThreads }));

    expect(await screen.findByText("Conversa t-1")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /carregar mais conversas/i }),
    );

    // Erro ≠ vazio: lista preservada, cursor preservado para o retry.
    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(/Não foi possível carregar conversas anteriores/);
    expect(screen.getByText("Conversa t-2")).toBeInTheDocument();
    expect(screen.queryByText("Conversa t-0")).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", { name: /carregar mais conversas/i }),
    );
    expect(await screen.findByText("Conversa t-0")).toBeInTheDocument();
    expect(screen.getAllByText("Conversa t-1")).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: /carregar mais conversas/i }),
    ).not.toBeInTheDocument();
    expect(listThreads).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ cursor, limit: 40 }),
    );
    expect(listThreads).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ cursor, limit: 40 }),
    );
  });

  it("loads older messages by cursor; a page error keeps the history and retries", async () => {
    const cursor = { createdAt: "2026-12-10T10:02:00.000Z", id: "m-2" };
    const listMessagePage = vi
      .fn<MessagingScreenProvider["listMessagePage"]>()
      .mockResolvedValueOnce({
        items: [message("m-2", "02"), message("m-3", "03")],
        nextCursor: cursor,
      })
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({
        items: [message("m-1", "01"), message("m-2", "02")],
        nextCursor: null,
      });
    renderScreen(
      provider({
        listThreads: vi.fn(async () => ({
          items: [thread("t-2", "11")],
          nextCursor: null,
        })),
        listMessagePage,
      }),
      "/mensagens/business/t-2",
    );

    expect(await screen.findByText("mensagem m-3")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Carregar mensagens anteriores" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar mensagens anteriores.",
    );
    expect(screen.getByText("mensagem m-2")).toBeInTheDocument();
    expect(screen.queryByText("mensagem m-1")).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("button", {
        name: "Tentar carregar mensagens anteriores",
      }),
    );
    expect(await screen.findByText("mensagem m-1")).toBeInTheDocument();
    expect(screen.getAllByText("mensagem m-2")).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: /mensagens anteriores/i }),
    ).not.toBeInTheDocument();
    expect(listMessagePage).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ cursor, limit: 50, threadId: "t-2" }),
    );
  });

  it("shows inbox and thread load failures as errors with retry, never as empty", async () => {
    const listThreads = vi
      .fn<MessagingScreenProvider["listThreads"]>()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValue({ items: [thread("t-2", "11")], nextCursor: null });
    const listMessagePage = vi
      .fn<MessagingScreenProvider["listMessagePage"]>()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValue({
        items: [message("m-3", "03")],
        nextCursor: null,
      });
    renderScreen(
      provider({ listThreads, listMessagePage }),
      "/mensagens/business/t-2",
    );

    expect(
      await screen.findByText("Não foi possível carregar suas conversas."),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Não foi possível abrir esta conversa."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Inicie a conversa/)).not.toBeInTheDocument();
    expect(screen.queryByText("Nenhuma conversa ainda.")).not.toBeInTheDocument();

    const retries = screen.getAllByRole("button", {
      name: "Tentar novamente",
    });
    expect(retries).toHaveLength(2);
    await userEvent.click(retries[0]);
    // Lista + header da conversa aberta exibem o mesmo título.
    expect(
      (await screen.findAllByText("Conversa t-2")).length,
    ).toBeGreaterThanOrEqual(1);
    await userEvent.click(
      screen.getByRole("button", { name: "Tentar novamente" }),
    );
    expect(await screen.findByText("mensagem m-3")).toBeInTheDocument();
  });
});
