import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

interface FakeClient {
  url: string;
  focused: boolean;
  focus: () => Promise<FakeClient>;
}

function loadClickHandler(clientUrls: string[]) {
  const opened: string[] = [];
  const clientsList: FakeClient[] = clientUrls.map((url) => {
    const client: FakeClient = {
      url,
      focused: false,
      focus: () => {
        client.focused = true;
        return Promise.resolve(client);
      },
    };
    return client;
  });
  const listeners = new Map<string, (event: unknown) => void>();
  const clients = {
    matchAll: () => Promise.resolve(clientsList),
    openWindow: (url: string) => {
      opened.push(url);
      return Promise.resolve(null);
    },
    claim: () => Promise.resolve(),
  };
  const self = {
    location: {
      hostname: "achegue-se.example",
      origin: "https://achegue-se.example",
    },
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      listeners.set(type, handler);
    },
    registration: { showNotification: () => Promise.resolve() },
    clients,
    skipWaiting: () => Promise.resolve(),
  };
  runInNewContext(readFileSync(join(process.cwd(), "public/sw.js"), "utf8"), {
    self,
    caches: {},
    clients,
    console: { log: () => {}, error: () => {}, warn: () => {} },
    URL,
    fetch: () => Promise.reject(new Error("offline")),
  });
  const handler = listeners.get("notificationclick");
  if (!handler) throw new Error("notificationclick handler not registered");

  return {
    opened,
    clientsList,
    click: async (data: unknown, action = "") => {
      const waits: Promise<unknown>[] = [];
      handler({
        action,
        notification: { close: () => {}, data },
        waitUntil: (promise: Promise<unknown>) => waits.push(promise),
      });
      await Promise.all(waits);
    },
  };
}

describe("service worker notification click focus (onda 340B)", () => {
  it("focuses the tab already at the destination instead of opening a duplicate", async () => {
    const sw = loadClickHandler([
      "https://achegue-se.example/mensagens/business/thread-1",
    ]);

    await sw.click({
      type: "message",
      url: "/mensagens/business/thread-1",
    });

    expect(sw.clientsList[0].focused).toBe(true);
    expect(sw.opened).toEqual([]);
  });

  it("focuses the notifications tab for the default destination", async () => {
    const sw = loadClickHandler(["https://achegue-se.example/notificacoes"]);

    await sw.click({ type: "system" });

    expect(sw.clientsList[0].focused).toBe(true);
    expect(sw.opened).toEqual([]);
  });

  it("still opens a window when no tab is at the destination", async () => {
    const sw = loadClickHandler(["https://achegue-se.example/"]);

    await sw.click({
      type: "message",
      url: "/mensagens/business/thread-1",
    });

    expect(sw.clientsList[0].focused).toBe(false);
    expect(sw.opened).toEqual([
      "https://achegue-se.example/mensagens/business/thread-1",
    ]);
  });

  it("applies the same focus rule to notification actions", async () => {
    const sw = loadClickHandler([
      "https://achegue-se.example/mensagens/business/thread-1",
    ]);

    await sw.click(
      { type: "message", url: "/mensagens/business/thread-1" },
      "reply",
    );

    expect(sw.clientsList[0].focused).toBe(true);
    expect(sw.opened).toEqual([]);
  });
});
