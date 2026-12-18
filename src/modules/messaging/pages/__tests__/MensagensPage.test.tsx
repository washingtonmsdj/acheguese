import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import type {
  MessagingInboxMessage,
  MessagingInboxThread,
  MessagingProviderId,
} from "@/core/messaging";
import { MessagingInboxScreen, type MessagingScreenProvider } from "../MensagensPage";

vi.mock("@/core/messaging", () => ({
  getMessagingProvider: () => null,
  isMessagingProviderId: (value: string | undefined) =>
    value === "business" || value === "classifieds" || value === "community",
  messagingRoutes: {
    inbox: () => "/mensagens",
    thread: (providerId: string, threadId: string) =>
      `/mensagens/${providerId}/${threadId}`,
  },
}));

vi.mock("@/core/session/hooks/useSessionContext", () => ({
  useSessionContext: () => ({ activeProfile: null, isLoading: false }),
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const profile = { id: "profile-1", displayName: "Pessoa Teste" };

function thread(
  providerId: MessagingProviderId,
  threadId: string,
  title: string,
  lastMessageAt: string,
): MessagingInboxThread {
  return {
    providerId,
    threadId,
    title,
    subtitle: null,
    avatarUrl: null,
    counterpartyProfileId: "counterparty-1",
    lastMessageAt,
    lastMessageText: `Última de ${title}`,
    unreadCount: 0,
    blockedByMe: false,
    blockedByOther: false,
    closedAt: null,
  };
}

function message(id: string, body: string, createdAt: string): MessagingInboxMessage {
  return {
    providerId: "business",
    id,
    threadId: "thread-1",
    senderProfileId: "counterparty-1",
    body,
    isRemoved: false,
    createdAt,
  };
}

function fakeProvider(
  id: MessagingProviderId,
  overrides: Partial<MessagingScreenProvider> = {},
): MessagingScreenProvider {
  return {
    id,
    label: id,
    listThreads: vi.fn(async () => ({ items: [], nextCursor: null })),
    listMessagePage: vi.fn(async () => ({ items: [], nextCursor: null })),
    sendMessage: vi.fn(async () => message("sent", "enviada", "2026-01-04T10:00:00.000Z")),
    markThreadRead: vi.fn(async () => undefined),
    subscribeToThread: vi.fn(() => ({ unsubscribe: vi.fn() })),
    ...overrides,
  };
}

function renderScreen(
  providers: MessagingScreenProvider[],
  initialEntry = "/mensagens",
  activeProfile = profile,
) {
  const element = (
    <MessagingInboxScreen providers={providers} activeProfile={activeProfile} />
  );
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/mensagens" element={element} />
        <Route path="/mensagens/:providerId/:threadId" element={element} />
      </Routes>
    </MemoryRouter>,
  );
}

function visibleThreadTitles(): string[] {
  return screen
    .getAllByText(/^Conversa /)
    .map((node) => node.textContent ?? "");
}

describe("MessagingInboxScreen pagination", () => {
  it("loads the next inbox page per provider cursor, deduping and sorting by lastMessageAt desc", async () => {
    const businessCursor = { lastMessageAt: "2026-01-01T10:00:00.000Z", id: "b1" };
    const communityCursor = { lastMessageAt: "2026-01-02T10:00:00.000Z", id: "c1" };
    const business = fakeProvider("business", {
      listThreads: vi.fn(async (query) =>
        query.cursor
          ? {
              items: [
                thread("business", "b1", "Conversa B1", "2026-01-01T10:00:00.000Z"),
                thread("business", "b0", "Conversa B0", "2025-12-31T10:00:00.000Z"),
              ],
              nextCursor: null,
            }
          : {
              items: [
                thread("business", "b2", "Conversa B2", "2026-01-03T10:00:00.000Z"),
                thread("business", "b1", "Conversa B1", "2026-01-01T10:00:00.000Z"),
              ],
              nextCursor: businessCursor,
            },
      ),
    });
    const community = fakeProvider("community", {
      listThreads: vi.fn(async (query) =>
        query.cursor
          ? {
              items: [
                thread("community", "c0", "Conversa C0", "2026-01-01T12:00:00.000Z"),
              ],
              nextCursor: null,
            }
          : {
              items: [
                thread("community", "c1", "Conversa C1", "2026-01-02T10:00:00.000Z"),
              ],
              nextCursor: communityCursor,
            },
      ),
    });

    renderScreen([business, community]);

    expect(await screen.findByText("Conversa B2")).toBeInTheDocument();
    expect(visibleThreadTitles()).toEqual(["Conversa B2", "Conversa C1", "Conversa B1"]);

    fireEvent.click(screen.getByRole("button", { name: "Carregar mais conversas" }));

    expect(await screen.findByText("Conversa B0")).toBeInTheDocument();
    expect(visibleThreadTitles()).toEqual([
      "Conversa B2",
      "Conversa C1",
      "Conversa C0",
      "Conversa B1",
      "Conversa B0",
    ]);
    expect(screen.getAllByText("Conversa B1")).toHaveLength(1);
    expect(business.listThreads).toHaveBeenLastCalledWith(
      expect.objectContaining({ profileId: "profile-1", limit: 40, cursor: businessCursor }),
    );
    expect(community.listThreads).toHaveBeenLastCalledWith(
      expect.objectContaining({ profileId: "profile-1", limit: 40, cursor: communityCursor }),
    );
    expect(
      screen.queryByRole("button", { name: "Carregar mais conversas" }),
    ).not.toBeInTheDocument();
  });

  it("preserves the loaded list and cursor when the next page fails, allowing retry", async () => {
    let pageTwoAttempts = 0;
    const business = fakeProvider("business", {
      listThreads: vi.fn(async (query) => {
        if (!query.cursor) {
          return {
            items: [thread("business", "b1", "Conversa B1", "2026-01-02T10:00:00.000Z")],
            nextCursor: { lastMessageAt: "2026-01-02T10:00:00.000Z", id: "b1" },
          };
        }
        pageTwoAttempts += 1;
        if (pageTwoAttempts === 1) throw new Error("network down");
        return {
          items: [thread("business", "b0", "Conversa B0", "2026-01-01T10:00:00.000Z")],
          nextCursor: null,
        };
      }),
    });

    renderScreen([business]);
    expect(await screen.findByText("Conversa B1")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Carregar mais conversas" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Não foi possível carregar mais conversas.",
    );
    expect(screen.getByText("Conversa B1")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Tentar carregar mais conversas" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Tentar carregar mais conversas" }));

    expect(await screen.findByText("Conversa B0")).toBeInTheDocument();
    expect(visibleThreadTitles()).toEqual(["Conversa B1", "Conversa B0"]);
  });

  it("resets cursors immediately on search change and reloads without a cursor", async () => {
    const business = fakeProvider("business", {
      listThreads: vi.fn(async (query) => ({
        items: [
          thread(
            "business",
            query.search ? "found" : "b1",
            query.search ? "Conversa Achada" : "Conversa B1",
            "2026-01-02T10:00:00.000Z",
          ),
        ],
        nextCursor: { lastMessageAt: "2026-01-02T10:00:00.000Z", id: "b1" },
      })),
    });

    renderScreen([business]);
    expect(await screen.findByText("Conversa B1")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Carregar mais conversas" }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Buscar conversas"), {
      target: { value: "achada" },
    });

    // Cursor from the previous query is gone before the debounced reload.
    expect(
      screen.queryByRole("button", { name: "Carregar mais conversas" }),
    ).not.toBeInTheDocument();

    expect(await screen.findByText("Conversa Achada")).toBeInTheDocument();
    expect(business.listThreads).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: "achada" }),
    );
    expect(business.listThreads).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ cursor: expect.anything() }),
    );
  });

  it("prepends older messages deduped by id without forcing scroll to the latest", async () => {
    const messageCursor = { createdAt: "2026-01-02T10:00:00.000Z", id: "m2" };
    const business = fakeProvider("business", {
      listThreads: vi.fn(async () => ({
        items: [thread("business", "thread-1", "Conversa B1", "2026-01-03T10:00:00.000Z")],
        nextCursor: null,
      })),
      listMessagePage: vi.fn(async (query) =>
        query.cursor
          ? {
              items: [
                message("m0", "Mensagem zero", "2026-01-01T09:00:00.000Z"),
                message("m1", "Mensagem um", "2026-01-01T10:00:00.000Z"),
                message("m2", "Mensagem dois", "2026-01-02T10:00:00.000Z"),
              ],
              nextCursor: null,
            }
          : {
              items: [
                message("m2", "Mensagem dois", "2026-01-02T10:00:00.000Z"),
                message("m3", "Mensagem três", "2026-01-03T10:00:00.000Z"),
              ],
              nextCursor: messageCursor,
            },
      ),
    });

    renderScreen([business], "/mensagens/business/thread-1");

    expect(await screen.findByText("Mensagem três")).toBeInTheDocument();
    const log = screen.getByRole("log", { name: "Histórico da conversa" });
    Object.defineProperty(log, "scrollHeight", { configurable: true, value: 1000 });
    Object.defineProperty(log, "clientHeight", { configurable: true, value: 100 });
    log.scrollTop = 200;

    fireEvent.click(
      screen.getByRole("button", { name: "Carregar mensagens anteriores" }),
    );

    expect(await screen.findByText("Mensagem zero")).toBeInTheDocument();
    expect(
      screen
        .getAllByText(/^Mensagem (zero|um|dois|três)$/)
        .map((node) => node.textContent),
    ).toEqual(["Mensagem zero", "Mensagem um", "Mensagem dois", "Mensagem três"]);
    expect(screen.getAllByText("Mensagem dois")).toHaveLength(1);
    expect(business.listMessagePage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        profileId: "profile-1",
        threadId: "thread-1",
        limit: 50,
        cursor: messageCursor,
      }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Carregar mensagens anteriores" }),
      ).not.toBeInTheDocument(),
    );
    // Reader position preserved: prepend did not jump to scrollHeight (1000).
    expect(log.scrollTop).toBe(200);
  });
});
