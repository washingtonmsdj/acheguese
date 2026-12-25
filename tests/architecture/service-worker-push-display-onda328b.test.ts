import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

interface ShownNotification {
  title: unknown;
  options: Record<string, unknown>;
}

function loadPushHandler() {
  const shown: ShownNotification[] = [];
  const listeners = new Map<string, (event: unknown) => void>();
  const self = {
    location: { hostname: "achegue-se.example", origin: "https://achegue-se.example" },
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      listeners.set(type, handler);
    },
    registration: {
      showNotification: (title: unknown, options: Record<string, unknown>) => {
        shown.push({ title, options });
        return Promise.resolve();
      },
    },
    clients: { matchAll: () => Promise.resolve([]), claim: () => Promise.resolve() },
    skipWaiting: () => Promise.resolve(),
  };
  runInNewContext(readFileSync(join(process.cwd(), "public/sw.js"), "utf8"), {
    self,
    caches: {},
    clients: self.clients,
    console: { log: () => {}, error: () => {}, warn: () => {} },
    URL,
    fetch: () => Promise.reject(new Error("offline")),
  });
  const handler = listeners.get("push");
  if (!handler) throw new Error("push handler not registered");

  return async (data: unknown, raw = false) => {
    const waits: Promise<unknown>[] = [];
    handler({
      data:
        data === null
          ? null
          : {
              json: () => {
                if (raw) throw new SyntaxError("invalid json");
                return data;
              },
            },
      waitUntil: (promise: Promise<unknown>) => waits.push(promise),
    });
    await Promise.all(waits);
    return shown;
  };
}

describe("service worker push display (onda 328B)", () => {
  it("does not collapse distinct pushes into a shared default tag", async () => {
    const push = loadPushHandler();
    await push({ title: "Mensagem de Ana", body: "Oi" });
    const shown = await push({ title: "Pedido atualizado", body: "Saiu para entrega" });

    expect(shown).toHaveLength(2);
    expect(shown[0].options.tag).not.toBe("default");
    expect(shown[1].options.tag).not.toBe(shown[0].options.tag);
  });

  it("re-alerts when an identified notification replaces the previous one", async () => {
    const push = loadPushHandler();
    const shown = await push({
      title: "Nova mensagem",
      body: "Oi",
      data: { type: "message", conversationId: "conv-1", url: "/mensagens/conv-1" },
    });

    expect(shown[0].options.tag).toContain("conv-1");
    expect(shown[0].options.renotify).toBe(true);
  });

  it("shows an honest generic notification instead of dropping an unreadable push", async () => {
    const push = loadPushHandler();
    await push(null);
    const shown = await push("not-json", true);

    expect(shown).toHaveLength(2);
    for (const notification of shown) {
      expect(typeof notification.title).toBe("string");
      expect(notification.title).not.toBe("");
      expect(notification.options.data).toEqual({});
    }
    expect(shown[0].options.tag).not.toBe(shown[1].options.tag);
  });

  it("never renders non-string fields or external branding assets", async () => {
    const push = loadPushHandler();
    const shown = await push({
      title: { text: "Promo" },
      body: 42,
      icon: "https://evil.example/icon.png",
      badge: "//evil.example/badge.png",
      image: "https://evil.example/banner.png",
      actions: [{ action: "open", title: "Abrir" }, { action: 1 }, "junk"],
      requireInteraction: "yes",
      data: "junk",
    });

    expect(shown[0].title).toBe("Nova Notificação");
    expect(shown[0].options.body).toBe("");
    expect(shown[0].options.icon).toBe("/icon-192x192.png");
    expect(shown[0].options.badge).toBe("/badge-72x72.png");
    expect(shown[0].options.image).toBeUndefined();
    expect(shown[0].options.actions).toEqual([{ action: "open", title: "Abrir" }]);
    expect(shown[0].options.requireInteraction).toBe(false);
    expect(shown[0].options.data).toEqual({});
  });

  it("keeps a well-formed payload intact", async () => {
    const push = loadPushHandler();
    const shown = await push({
      title: "Teste",
      body: "Funcionando",
      icon: "/icon-512x512.png",
      tag: "test-notification",
      requireInteraction: true,
      data: { type: "test", url: "/notificacoes" },
    });

    expect(shown[0].title).toBe("Teste");
    expect(shown[0].options.body).toBe("Funcionando");
    expect(shown[0].options.icon).toBe("/icon-512x512.png");
    expect(shown[0].options.tag).toBe("test-notification");
    expect(shown[0].options.renotify).toBe(true);
    expect(shown[0].options.requireInteraction).toBe(true);
    expect(shown[0].options.data).toEqual({ type: "test", url: "/notificacoes" });
  });
});
