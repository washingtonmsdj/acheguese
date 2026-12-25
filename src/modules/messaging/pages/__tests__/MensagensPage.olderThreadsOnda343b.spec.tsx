import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import type { MessagingInboxThread, MessagingProviderId } from "@/core/messaging";
import {
  MessagingInboxScreen,
  type MessagingScreenProvider,
} from "../MensagensPage";

const profile = { id: "profile-1", displayName: "Perfil Teste" };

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
    counterpartyProfileId: "other-1",
    lastMessageAt,
    lastMessageText: "oi",
    unreadCount: 0,
    blockedByMe: false,
    blockedByOther: false,
    closedAt: null,
  };
}

function makeProvider(
  id: MessagingProviderId,
  listThreads: MessagingScreenProvider["listThreads"],
): MessagingScreenProvider {
  return {
    id,
    label: id,
    listThreads,
    listMessagePage: vi.fn(async () => ({ items: [], nextCursor: null })),
    sendMessage: vi.fn(async () => {
      throw new Error("unused");
    }),
    markThreadRead: vi.fn(async () => undefined),
    subscribeToThread: vi.fn(() => ({ unsubscribe: () => undefined })),
  };
}

function renderScreen(providers: MessagingScreenProvider[]) {
  return render(
    <MemoryRouter initialEntries={["/mensagens"]}>
      <Routes>
        <Route
          path="/mensagens"
          element={
            <MessagingInboxScreen providers={providers} activeProfile={profile} />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

const cursor = { lastMessageAt: "2026-12-18T12:00:00.000Z", id: "thread-1" };

describe("MensagensPage conversas anteriores (onda 343B)", () => {
  it("pagina a lista pelo cursor do provider, sem duplicar nem repedir quem acabou", async () => {
    const businessList = vi.fn(async (query: { cursor?: unknown }) =>
      query.cursor
        ? {
            items: [
              thread("business", "thread-1", "Loja Recente", cursor.lastMessageAt),
              thread("business", "thread-0", "Loja Antiga", "2026-12-10T12:00:00.000Z"),
            ],
            nextCursor: null,
          }
        : {
            items: [
              thread("business", "thread-1", "Loja Recente", cursor.lastMessageAt),
            ],
            nextCursor: cursor,
          },
    );
    const communityList = vi.fn(async () => ({
      items: [
        thread("community", "thread-9", "Vizinhança", "2026-12-17T12:00:00.000Z"),
      ],
      nextCursor: null,
    }));
    renderScreen([
      makeProvider("business", businessList as MessagingScreenProvider["listThreads"]),
      makeProvider("community", communityList as MessagingScreenProvider["listThreads"]),
    ]);

    fireEvent.click(
      await screen.findByRole("button", { name: /conversas anteriores/i }),
    );

    expect(await screen.findByText("Loja Antiga")).toBeTruthy();
    expect(screen.getAllByText("Loja Recente")).toHaveLength(1);
    expect(businessList).toHaveBeenLastCalledWith(
      expect.objectContaining({ profileId: "profile-1", cursor }),
    );
    // Provider sem cursor não é repedido na paginação.
    expect(communityList).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /conversas anteriores/i }),
      ).toBeNull(),
    );
  });

  it("erro ao paginar mantém a lista e o botão como retry", async () => {
    let attempts = 0;
    const listThreads = vi.fn(async (query: { cursor?: unknown }) => {
      if (!query.cursor) {
        return {
          items: [
            thread("business", "thread-1", "Loja Recente", cursor.lastMessageAt),
          ],
          nextCursor: cursor,
        };
      }
      attempts += 1;
      if (attempts === 1) throw new Error("falha de rede");
      return {
        items: [
          thread("business", "thread-0", "Loja Antiga", "2026-12-10T12:00:00.000Z"),
        ],
        nextCursor: null,
      };
    });
    renderScreen([
      makeProvider("business", listThreads as MessagingScreenProvider["listThreads"]),
    ]);

    fireEvent.click(
      await screen.findByRole("button", { name: /conversas anteriores/i }),
    );

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("Loja Recente")).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /conversas anteriores/i }),
    );
    expect(await screen.findByText("Loja Antiga")).toBeTruthy();
  });

  it("sem cursor não mostra botão de conversas anteriores", async () => {
    const listThreads = vi.fn(async () => ({
      items: [
        thread("business", "thread-1", "Loja Recente", cursor.lastMessageAt),
      ],
      nextCursor: null,
    }));
    renderScreen([
      makeProvider("business", listThreads as MessagingScreenProvider["listThreads"]),
    ]);

    expect(await screen.findByText("Loja Recente")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /conversas anteriores/i }),
    ).toBeNull();
  });
});
