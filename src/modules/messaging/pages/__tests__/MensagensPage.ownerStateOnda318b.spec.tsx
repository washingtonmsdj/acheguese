import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import type { MessagingInboxMessage, MessagingInboxThread } from "@/core/messaging";
import {
  MessagingInboxScreen,
  type MessagingScreenProvider,
} from "../MensagensPage";

const profileA = { id: "profile-a", displayName: "Perfil A" };
const profileB = { id: "profile-b", displayName: "Perfil B" };

function thread(threadId: string, title: string): MessagingInboxThread {
  return {
    providerId: "business",
    threadId,
    title,
    subtitle: null,
    avatarUrl: null,
    counterpartyProfileId: "company-1",
    lastMessageAt: "2026-12-18T10:00:00.000Z",
    lastMessageText: `preview de ${title}`,
    unreadCount: 0,
    blockedByMe: false,
    blockedByOther: false,
    closedAt: null,
  };
}

function message(body: string): MessagingInboxMessage {
  return {
    providerId: "business",
    id: `msg-${body}`,
    threadId: "thread-a",
    senderProfileId: "company-1",
    body,
    isRemoved: false,
    createdAt: "2026-12-18T10:05:00.000Z",
  };
}

function setup(options: { failForB?: boolean; failSearch?: boolean } = {}) {
  const provider: MessagingScreenProvider = {
    id: "business",
    label: "Empresas",
    listThreads: vi.fn(async (query) => {
      if (options.failSearch && query.search) throw new Error("offline");
      if (query.profileId === profileB.id) {
        if (options.failForB) throw new Error("offline");
        return { items: [thread("thread-b", "Empresa Beta")], nextCursor: null };
      }
      return { items: [thread("thread-a", "Empresa Alfa")], nextCursor: null };
    }),
    listMessagePage: vi.fn(async (query) => {
      if (query.profileId === profileB.id) throw new Error("sem acesso");
      return { items: [message("segredo da alfa")], nextCursor: null };
    }),
    sendMessage: vi.fn(async () => message("enviada")),
    markThreadRead: vi.fn(async () => undefined),
    subscribeToThread: vi.fn(() => ({ unsubscribe: vi.fn() })),
  };
  const element = (profile: typeof profileA) => (
    <MemoryRouter initialEntries={["/mensagens/business/thread-a"]}>
      <Routes>
        <Route
          path="/mensagens/:providerId/:threadId"
          element={
            <MessagingInboxScreen providers={[provider]} activeProfile={profile} />
          }
        />
      </Routes>
    </MemoryRouter>
  );
  const view = render(element(profileA));
  return { provider, rerenderProfile: (p: typeof profileA) => view.rerender(element(p)) };
}

describe("MensagensPage estado com dono (onda 318B)", () => {
  it("troca de perfil nao exibe conversas/mensagens do anterior, nem quando a carga nova falha", async () => {
    const { rerenderProfile } = setup({ failForB: true });
    expect(await screen.findAllByText("Empresa Alfa")).not.toHaveLength(0);
    expect(await screen.findByText("segredo da alfa")).toBeInTheDocument();

    rerenderProfile(profileB);
    // Primeiro render do perfil novo: nada do anterior, sem vazio falso.
    expect(screen.queryAllByText("Empresa Alfa")).toHaveLength(0);
    expect(screen.queryByText("preview de Empresa Alfa")).not.toBeInTheDocument();
    expect(screen.queryByText("segredo da alfa")).not.toBeInTheDocument();
    expect(screen.queryByText("Nenhuma conversa ainda.")).not.toBeInTheDocument();

    // Carga do perfil novo falhando: erro, nao a caixa do anterior.
    expect(
      await screen.findByText("Não foi possível carregar suas conversas."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryAllByText("Empresa Alfa")).toHaveLength(0),
    );
    expect(screen.queryByText("segredo da alfa")).not.toBeInTheDocument();
  });

  it("perfil novo que carrega ve as proprias conversas", async () => {
    const { rerenderProfile } = setup();
    expect(await screen.findAllByText("Empresa Alfa")).not.toHaveLength(0);

    rerenderProfile(profileB);
    expect(await screen.findByText("Empresa Beta")).toBeInTheDocument();
    expect(screen.queryAllByText("Empresa Alfa")).toHaveLength(0);
  });

  it("falha de recarga no mesmo perfil preserva as conversas (erro nao e vazio)", async () => {
    setup({ failSearch: true });
    expect(await screen.findAllByText("Empresa Alfa")).not.toHaveLength(0);

    fireEvent.change(screen.getByLabelText("Buscar conversas"), {
      target: { value: "alfa" },
    });
    expect(
      await screen.findByText("Não foi possível carregar suas conversas."),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryAllByText("Empresa Alfa")).not.toHaveLength(0),
    );
  });
});
