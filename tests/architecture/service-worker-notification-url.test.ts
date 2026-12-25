import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { isSafeInternalPath } from "../../src/shared/utils/internalPathSafety";

/**
 * Comportamento do `notificationclick` do SW (onda 261 ⭐A): push nunca
 * abre destino externo. O SW real (`public/sw.js`) é avaliado num `vm`
 * com `self`/`clients` mockados e o handler capturado é exercitado —
 * não é leitura por regex do handler.
 */

const ROOT = process.cwd();
const ORIGIN = "https://app.acheguese.example";

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

interface SwHarness {
  click: (data: unknown, action?: string) => Promise<string[]>;
  focusExisting: (
    data: unknown,
    clientUrl: string,
  ) => Promise<{ focused: boolean; opened: string[] }>;
  resolve: (url: unknown, fallback?: string) => string;
  swIsSafeInternalPath: (input: string) => boolean;
}

function loadServiceWorker(): SwHarness {
  const listeners = new Map<string, (event: unknown) => void>();
  const opened: string[] = [];
  let existingClients: Array<{ url: string; focus: () => Promise<void> }> = [];

  const clients = {
    openWindow: vi.fn(async (url: string) => {
      opened.push(url);
    }),
    matchAll: vi.fn(async () => existingClients),
    claim: vi.fn(async () => undefined),
  };
  const self = {
    location: { hostname: "app.acheguese.example", origin: ORIGIN },
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      listeners.set(type, handler);
    },
    clients,
    registration: { showNotification: vi.fn(), unregister: vi.fn() },
    skipWaiting: vi.fn(),
  };
  const context = createContext({
    self,
    clients,
    caches: { open: vi.fn(), keys: vi.fn(async () => []), delete: vi.fn() },
    console: { log: vi.fn(), error: vi.fn() },
    URL,
    setTimeout,
    clearTimeout,
  });
  runInContext(read("public/sw.js"), context);

  const handler = listeners.get("notificationclick");
  if (!handler) throw new Error("notificationclick handler não registrado");

  async function dispatch(data: unknown, action?: string): Promise<void> {
    opened.length = 0;
    let waited: Promise<unknown> | undefined;
    handler({
      action,
      notification: { close: vi.fn(), data },
      waitUntil: (promise: Promise<unknown>) => {
        waited = promise;
      },
    });
    await waited;
  }

  return {
    click: async (data, action) => {
      existingClients = [];
      await dispatch(data, action);
      return [...opened];
    },
    focusExisting: async (data, clientUrl) => {
      let focused = false;
      existingClients = [
        {
          url: clientUrl,
          focus: async () => {
            focused = true;
          },
        },
      ];
      await dispatch(data);
      return { focused, opened: [...opened] };
    },
    resolve: (url, fallback) =>
      (
        context as {
          getLaunchSafeNotificationUrl: (u: unknown, f?: string) => string;
        }
      ).getLaunchSafeNotificationUrl(url, fallback),
    swIsSafeInternalPath: (input) =>
      (
        context as { isSafeInternalPath: (i: string) => boolean }
      ).isSafeInternalPath(input),
  };
}

const SAFE_PATHS = [
  "/mensagens",
  "/ba/salvador/empresas",
  "/ba/salvador?voltar=%2Fconta",
  "/notificacoes#topo",
];

const UNSAFE_URLS: unknown[] = [
  "https://evil.example/phishing",
  "//evil.example/phishing",
  "/\\evil.example/phishing",
  "/%2fevil.example",
  "/%5cevil.example",
  "/%252fevil.example",
  "javascript:alert(1)",
  "data:text/html,<h1>xss</h1>",
  `http://app.acheguese.example/mensagens`,
  "mailto:contato@example.com",
  "#hash",
  "mensagens",
  "",
  "   ",
  " /mensagens",
  "/mensagens ",
  "/mensagens\u0001",
  `/${"a".repeat(2048)}`,
  42,
  null,
  undefined,
  { toString: () => "https://evil.example" },
  ["/mensagens"],
];

describe("service worker notificationclick URL safety", () => {
  const sw = loadServiceWorker();

  it("abre caminho interno seguro como URL absoluta da própria origem", async () => {
    for (const path of SAFE_PATHS) {
      await expect(sw.click({ type: "social", url: path })).resolves.toEqual([
        `${ORIGIN}${path}`,
      ]);
    }
  });

  it("normaliza absoluto https da própria origem para o caminho interno", async () => {
    await expect(
      sw.click({ type: "social", url: `${ORIGIN}/mensagens/1?x=1#y` }),
    ).resolves.toEqual([`${ORIGIN}/mensagens/1?x=1#y`]);
    // userinfo/host são descartados na reconstrução
    await expect(
      sw.click({
        type: "social",
        url: "https://user:pass@app.acheguese.example/conta",
      }),
    ).resolves.toEqual([`${ORIGIN}/conta`]);
  });

  it("URL externa/insegura cai no fallback por tipo, nunca abre o destino cru", async () => {
    for (const url of UNSAFE_URLS) {
      await expect(
        sw.click({ type: "social", url }),
        String(url),
      ).resolves.toEqual([`${ORIGIN}/notificacoes`]);
      await expect(
        sw.click({ type: "message", url }),
        String(url),
      ).resolves.toEqual([`${ORIGIN}/mensagens`]);
      await expect(
        sw.click({ type: "message", url }, "reply"),
        String(url),
      ).resolves.toEqual([`${ORIGIN}/mensagens`]);
    }
  });

  it("rota pausada cai no fallback, inclusive absoluta e com query", async () => {
    // Pausados de verdade caem no fallback; eventos/agenda e ativo (277).
    for (const url of [
      "/classificados?origem=push",
      `${ORIGIN}/vagas/1`,
      "/mobilidade/corrida/1",
      "/mobilidade?origem=push",
      `${ORIGIN}/mobilidade/corrida/1`,
      "/settings/subscription",
    ]) {
      await expect(sw.click({ type: "social", url }), url).resolves.toEqual([
        `${ORIGIN}/notificacoes`,
      ]);
    }
  });

  it("ações mortas accept/decline não leem URL do payload", async () => {
    const data = {
      type: "social",
      acceptUrl: "https://evil.example/accept",
      declineUrl: "/mensagens",
    };
    await expect(sw.click(data, "accept")).resolves.toEqual([
      `${ORIGIN}/notificacoes`,
    ]);
    await expect(sw.click(data, "decline")).resolves.toEqual([
      `${ORIGIN}/notificacoes`,
    ]);
    expect(read("public/sw.js")).not.toContain("acceptUrl");
    expect(read("public/sw.js")).not.toContain("declineUrl");
  });

  it("destinos hardcoded e view passam pelo mesmo resolver", async () => {
    await expect(sw.click({ type: "security" })).resolves.toEqual([
      `${ORIGIN}/conta/seguranca`,
    ]);
    await expect(sw.click({ type: "social" }, "settings")).resolves.toEqual([
      `${ORIGIN}/conta/notificacoes`,
    ]);
    await expect(
      sw.click({ type: "social", url: "https://evil.example" }, "view"),
    ).resolves.toEqual([`${ORIGIN}/notificacoes`]);
    await expect(sw.click(null)).resolves.toEqual([`${ORIGIN}/notificacoes`]);
  });

  it("orderId é codificado e vazio cai no fallback", async () => {
    // /gastronomia é rota pausada: mesmo codificado, o gate fecha.
    await expect(
      sw.click({ type: "order", orderId: "../../mensagens" }),
    ).resolves.toEqual([`${ORIGIN}/notificacoes`]);
    await expect(sw.click({ type: "order" })).resolves.toEqual([
      `${ORIGIN}/notificacoes`,
    ]);
  });

  it("foco casa cliente já no destino absoluto, sem abrir janela nova", async () => {
    const result = await sw.focusExisting(
      { type: "message", url: "/mensagens/1" },
      `${ORIGIN}/mensagens/1`,
    );
    expect(result.focused).toBe(true);
    expect(result.opened).toEqual([]);
  });

  it("predicado do SW tem paridade com o SSOT em src/", () => {
    const cases = [
      ...SAFE_PATHS,
      "//evil.example",
      "/\\evil.example",
      "/%2fevil.example",
      "/%5cevil.example",
      "/%252fevil.example",
      "mensagens",
      "#hash",
      "/",
    ];
    for (const input of cases) {
      expect(sw.swIsSafeInternalPath(input), input).toBe(
        isSafeInternalPath(input),
      );
    }
  });

  it("bloco compartilhado do SW é verbatim do SSOT e o limite espelha a config", () => {
    const extract = (text: string) =>
      text.match(
        /\/\/ <sw-shared:internal-path-safety>[\s\S]*?\/\/ <\/sw-shared:internal-path-safety>/,
      )?.[0];
    const fromSource = extract(read("src/shared/utils/internalPathSafety.ts"));
    const fromSw = extract(read("public/sw.js"));
    expect(fromSource).toBeTruthy();
    expect(fromSw).toBe(fromSource);

    const configMax = read("src/shared/config/security.config.ts").match(
      /MAX_URL_LENGTH:\s*(\d+)/,
    )?.[1];
    const swMax = read("public/sw.js").match(
      /const MAX_NOTIFICATION_URL_LENGTH = (\d+);/,
    )?.[1];
    expect(swMax).toBe(configMax);
  });
});
