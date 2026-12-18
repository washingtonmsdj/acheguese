import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

/**
 * Cache runtime do SW e allowlist de asset publico cacheavel.
 * Regressao barrada: o handler anterior gravava qualquer GET ok
 * same-origin (HTML de /conta|/admin, /api/*, release.json) no Cache
 * Storage ignorando Cache-Control, e servia JS/CSS sem hash
 * cache-first para sempre. Cache Storage e por origem, sem dono:
 * conteudo privado gravado ali volta apos logout/outro usuario.
 */

const ORIGIN = "https://acheguese.com.br";

type Handler = (event: never) => void;

function loadSw(fetchImpl: (request: unknown) => Promise<Response>) {
  const handlers = new Map<string, Handler>();
  const puts: Array<{ cache: string; url: string }> = [];
  const stores = new Map<string, Map<string, Response>>();
  const skipWaiting = vi.fn(async () => undefined);

  const cacheFor = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name)!;
    return {
      match: async (request: { url: string } | string) =>
        store.get(typeof request === "string" ? `${ORIGIN}${request}` : request.url),
      put: async (request: { url: string }, response: Response) => {
        puts.push({ cache: name, url: request.url });
        store.set(request.url, response);
      },
      add: async (asset: string) => {
        const response = await fetchImpl({ url: `${ORIGIN}${asset}` });
        if (!response.ok) throw new Error(`precache ${asset}: ${response.status}`);
        store.set(`${ORIGIN}${asset}`, response);
      },
      keys: async () => [...store.keys()].map((url) => ({ url })),
      delete: async (request: { url: string }) => store.delete(request.url),
    };
  };

  const caches = {
    open: async (name: string) => cacheFor(name),
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (request: string) => {
      for (const store of stores.values()) {
        const hit = store.get(`${ORIGIN}${request}`);
        if (hit) return hit;
      }
      return undefined;
    },
  };

  const self = {
    location: { hostname: "acheguese.com.br", origin: ORIGIN },
    addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
    skipWaiting,
    clients: { claim: async () => undefined, matchAll: async () => [] },
    registration: { unregister: async () => true, showNotification: async () => undefined },
  };

  const sandbox = createContext({
    self,
    caches,
    fetch: fetchImpl,
    clients: self.clients,
    console: { log: () => undefined, error: () => undefined },
    URL,
    Response,
    Headers,
    setTimeout,
    clearTimeout,
  });
  runInContext(readFileSync(join(process.cwd(), "public/sw.js"), "utf8"), sandbox);

  async function dispatchFetch(init: {
    path: string;
    mode?: string;
    headers?: Record<string, string>;
  }): Promise<Response | null> {
    const request = {
      url: `${ORIGIN}${init.path}`,
      method: "GET",
      mode: init.mode ?? "cors",
      destination: "",
      headers: new Headers(init.headers ?? {}),
    };
    let responded: Promise<Response> | null = null;
    handlers.get("fetch")!({
      request,
      respondWith: (promise: Promise<Response>) => {
        responded = promise;
      },
    } as never);
    return responded ? await responded : null;
  }

  async function dispatchLifecycle(type: "install" | "activate"): Promise<void> {
    let waited: Promise<unknown> | null = null;
    handlers.get(type)!({
      waitUntil: (promise: Promise<unknown>) => {
        waited = promise;
      },
    } as never);
    await waited;
  }

  return { dispatchFetch, dispatchLifecycle, puts, stores, skipWaiting };
}

const ok = (headers: Record<string, string> = {}) =>
  async () => new Response("body", { status: 200, headers });

describe("service worker runtime cache safety", () => {
  it.each([
    "/api/private-data",
    "/release.json",
    "/sitemap.xml",
    "/robots.txt",
    "/sw.js",
    "/service-worker.js",
    "/qualquer-coisa.json",
  ])("network-only, sem respondWith: %s", async (path) => {
    const fetchImpl = vi.fn(ok());
    const sw = loadSw(fetchImpl);
    expect(await sw.dispatchFetch({ path })).toBeNull();
    expect(sw.puts).toEqual([]);
  });

  it("navegacao privada nao grava HTML no cache", async () => {
    const sw = loadSw(
      ok({ "cache-control": "no-cache, no-store, must-revalidate", "content-type": "text/html" }),
    );
    const response = await sw.dispatchFetch({ path: "/conta/seguranca", mode: "navigate" });
    expect(response?.status).toBe(200);
    expect(sw.puts).toEqual([]);
  });

  it("navegacao offline serve a shell publica precacheada, nao HTML privado", async () => {
    let online = true;
    const sw = loadSw(async (request) => {
      if (!online) throw new Error("offline");
      const { url } = request as { url: string };
      return new Response(url.endsWith("/offline.html") ? "offline-page" : "shell", {
        status: 200,
      });
    });
    await sw.dispatchLifecycle("install");
    online = false;
    const response = await sw.dispatchFetch({ path: "/admin", mode: "navigate" });
    expect(await response!.text()).toBe("shell");
    expect(sw.puts).toEqual([]);
  });

  it("asset com hash immutable entra no cache", async () => {
    const sw = loadSw(ok({ "cache-control": "public, max-age=31536000, immutable" }));
    const response = await sw.dispatchFetch({ path: "/assets/index-abc123.js" });
    expect(response?.status).toBe(200);
    expect(sw.puts.map((put) => put.url)).toEqual([`${ORIGIN}/assets/index-abc123.js`]);
  });

  it.each(["no-store", "no-cache", "private, max-age=0"])(
    "resposta %s nunca entra no cache, mesmo asset com hash",
    async (cacheControl) => {
      const sw = loadSw(ok({ "cache-control": cacheControl }));
      await sw.dispatchFetch({ path: "/assets/index-abc123.js" });
      expect(sw.puts).toEqual([]);
    },
  );

  it("status diferente de 200 (206 parcial) nao entra no cache", async () => {
    const sw = loadSw(async () => new Response("partial", { status: 206 }));
    await sw.dispatchFetch({ path: "/images/hero.png" });
    expect(sw.puts).toEqual([]);
  });

  it.each([
    { authorization: "Bearer token" },
    { range: "bytes=0-99" },
  ])("request com header sensivel e network-only: %o", async (headers) => {
    const sw = loadSw(ok({ "cache-control": "public, max-age=31536000, immutable" }));
    expect(
      await sw.dispatchFetch({ path: "/assets/index-abc123.js", headers }),
    ).toBeNull();
    expect(sw.puts).toEqual([]);
  });

  it("JS sem hash revalida (SWR): serve cache e atualiza em background", async () => {
    let body = "v1";
    const sw = loadSw(async () => new Response(body, { status: 200 }));
    const first = await sw.dispatchFetch({ path: "/theme-init.js" });
    expect(await first!.text()).toBe("v1");

    body = "v2";
    const second = await sw.dispatchFetch({ path: "/theme-init.js" });
    expect(await second!.text()).toBe("v1");
    // A revalidacao em background gravou v2 para a proxima visita.
    await vi.waitFor(async () => {
      const third = await sw.dispatchFetch({ path: "/theme-init.js" });
      expect(await third!.text()).toBe("v2");
    });
  });

  it("manifest entra via SWR e fonte via cache-first", async () => {
    const sw = loadSw(ok({ "cache-control": "public, max-age=3600" }));
    await sw.dispatchFetch({ path: "/manifest.json" });
    await sw.dispatchFetch({ path: "/assets/font-abc.woff2" });
    expect(sw.puts.map((put) => put.url)).toEqual([
      `${ORIGIN}/manifest.json`,
      `${ORIGIN}/assets/font-abc.woff2`,
    ]);
    expect(sw.puts[1].cache).toMatch(/^fonts-v/);
  });

  it("install: um asset do precache falhando nao derruba os demais nem o skipWaiting", async () => {
    const sw = loadSw(async (request) => {
      const { url } = request as { url: string };
      return new Response("x", { status: url.endsWith("badge-72x72.png") ? 404 : 200 });
    });
    await sw.dispatchLifecycle("install");
    expect(sw.skipWaiting).toHaveBeenCalled();
    const staticStore = [...sw.stores.values()][0];
    expect(staticStore.has(`${ORIGIN}/offline.html`)).toBe(true);
    expect(staticStore.has(`${ORIGIN}/badge-72x72.png`)).toBe(false);
  });

  it("activate purga caches de versoes antigas (HTML/API privado ja gravado)", async () => {
    const sw = loadSw(ok());
    sw.stores.set("static-v2.0.9", new Map([[`${ORIGIN}/conta`, new Response("privado")]]));
    sw.stores.set("api-v2.0.9", new Map([[`${ORIGIN}/api/x`, new Response("privado")]]));
    await sw.dispatchLifecycle("activate");
    expect([...sw.stores.keys()]).not.toContain("static-v2.0.9");
    expect([...sw.stores.keys()]).not.toContain("api-v2.0.9");
  });
});
