import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import type { MessagingInboxThread } from "@/core/messaging";
import {
  MessagingInboxScreen,
  type MessagingScreenProvider,
} from "../MensagensPage";

const profile = { id: "profile-1", displayName: "Perfil Teste" };

function thread(title: string): MessagingInboxThread {
  return {
    providerId: "business",
    threadId: `thread-${title}`,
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

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (cause: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

type ThreadPage = { items: MessagingInboxThread[]; nextCursor: null };

function setup() {
  const pending = new Map<string, Deferred<ThreadPage>>();
  const listThreads = vi.fn(
    ({ search }: { search?: string }): Promise<ThreadPage> => {
      if (!search) {
        return Promise.resolve({ items: [thread("Empresa Alfa")], nextCursor: null });
      }
      const request = deferred<ThreadPage>();
      pending.set(search, request);
      return request.promise;
    },
  );
  const provider: MessagingScreenProvider = {
    id: "business",
    label: "Empresas",
    listThreads: listThreads as MessagingScreenProvider["listThreads"],
    listMessagePage: vi.fn(async () => ({ items: [], nextCursor: null })),
    sendMessage: vi.fn(async () => {
      throw new Error("not used");
    }),
    markThreadRead: vi.fn(async () => undefined),
    subscribeToThread: vi.fn(() => ({ unsubscribe: vi.fn() })),
  };
  render(
    <MemoryRouter initialEntries={["/mensagens"]}>
      <Routes>
        <Route
          path="/mensagens"
          element={
            <MessagingInboxScreen providers={[provider]} activeProfile={profile} />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return { pending, listThreads };
}

async function searchFor(term: string, pending: Map<string, Deferred<ThreadPage>>) {
  fireEvent.change(screen.getByLabelText("Buscar conversas"), {
    target: { value: term },
  });
  // Debounce de 250ms da tela antes de disparar a busca.
  await waitFor(() => expect(pending.has(term)).toBe(true), { timeout: 3000 });
  return pending.get(term)!;
}

describe("MensagensPage inbox search race (onda 303B)", () => {
  it("stale search resolving last does not overwrite the current search results", async () => {
    const { pending } = setup();
    expect(await screen.findByText("Empresa Alfa")).toBeInTheDocument();

    const beta = await searchFor("beta", pending);
    const gama = await searchFor("gama", pending);

    await act(async () => {
      gama.resolve({ items: [thread("Empresa Gama")], nextCursor: null });
    });
    expect(await screen.findByText("Empresa Gama")).toBeInTheDocument();

    await act(async () => {
      beta.resolve({ items: [thread("Empresa Beta")], nextCursor: null });
    });
    expect(screen.getByText("Empresa Gama")).toBeInTheDocument();
    expect(screen.queryByText("Empresa Beta")).not.toBeInTheDocument();
  });

  it("stale search failure does not surface an error over the current results", async () => {
    const { pending } = setup();
    expect(await screen.findByText("Empresa Alfa")).toBeInTheDocument();

    const beta = await searchFor("beta", pending);
    const gama = await searchFor("gama", pending);

    await act(async () => {
      gama.resolve({ items: [thread("Empresa Gama")], nextCursor: null });
    });
    expect(await screen.findByText("Empresa Gama")).toBeInTheDocument();

    await act(async () => {
      beta.reject(new Error("stale failure"));
    });
    expect(screen.getByText("Empresa Gama")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("stale search finishing does not end the loading state of the current search", async () => {
    const { pending } = setup();
    expect(await screen.findByText("Empresa Alfa")).toBeInTheDocument();

    const beta = await searchFor("beta", pending);
    const gama = await searchFor("gama", pending);

    await act(async () => {
      beta.resolve({ items: [thread("Empresa Beta")], nextCursor: null });
    });
    // A busca vigente ("gama") segue em voo: nada de vazio falso.
    expect(screen.getByLabelText("Conversas")).toHaveAttribute("aria-busy", "true");
    expect(
      screen.queryByText("Nenhuma conversa corresponde à sua busca."),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Empresa Beta")).not.toBeInTheDocument();

    await act(async () => {
      gama.resolve({ items: [thread("Empresa Gama")], nextCursor: null });
    });
    expect(await screen.findByText("Empresa Gama")).toBeInTheDocument();
    expect(screen.getByLabelText("Conversas")).toHaveAttribute("aria-busy", "false");
  });
});
