import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  SERVER_SUPABASE_FETCH_TIMEOUT_MS,
  SERVER_SUPABASE_STORAGE_TIMEOUT_MS,
  createServerSupabaseFetch,
  isServerStorageTransferUrl,
  serverSupabaseFetch,
  withServerSupabaseFetch,
} from "../../supabase/functions/_shared/supabaseFetch.ts";

// Onda 24: prazos server-side que NÃO passavam pelo helper da onda 20.
// A onda 20 fechou fetchWithoutRedirect/fetchFollowingAllowedRedirects/
// Stripe; restavam (1) os 66 createClient das Edge Functions sem
// global.fetch — fetch cru do Deno, sem prazo nenhum — e (2) o JWKS
// remoto da fixture de CI, cujo prazo era só o padrão implícito da jose.

const FUNCTIONS_ROOT = "supabase/functions";

function listProductionTsFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      files.push(...listProductionTsFiles(full));
    } else if (
      entry.name.endsWith(".ts") &&
      !entry.name.endsWith(".spec.ts") &&
      !entry.name.endsWith(".test.ts")
    ) {
      files.push(full);
    }
  }
  return files;
}

const productionFiles = listProductionTsFiles(FUNCTIONS_ROOT);
const read = (path: string) => readFileSync(path, "utf8");
const count = (source: string, token: string) => source.split(token).length - 1;

const hangingFetch = ((_input: unknown, init?: RequestInit) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () =>
      reject(new Error("abortado pelo prazo")),
    );
  })) as unknown as typeof fetch;

describe("edge functions: fetch do cliente Supabase server-side (onda 24)", () => {
  it("constantes declaradas: 30s comum, 120s transferência Storage", () => {
    expect(SERVER_SUPABASE_FETCH_TIMEOUT_MS).toBe(30_000);
    expect(SERVER_SUPABASE_STORAGE_TIMEOUT_MS).toBe(120_000);
  });

  it("chamada REST pendurada estoura o prazo declarado", async () => {
    const bounded = createServerSupabaseFetch({
      timeoutMs: 25,
      storageTimeoutMs: 5_000,
      fetchFn: hangingFetch,
    });
    await expect(
      bounded("https://projeto.supabase.co/rest/v1/profiles", {}),
    ).rejects.toThrow(/abortado pelo prazo/);
  });

  it("transferência Storage usa o teto de transferência, não o comum", async () => {
    const slowFetch = ((_input: unknown, init?: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        const timer = setTimeout(
          () => resolve(new Response("ok", { status: 200 })),
          100,
        );
        init?.signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(new Error("abortado pelo prazo"));
        });
      })) as unknown as typeof fetch;

    const bounded = createServerSupabaseFetch({
      timeoutMs: 25,
      storageTimeoutMs: 5_000,
      fetchFn: slowFetch,
    });

    // REST com a mesma lentidão morre no teto comum…
    await expect(
      bounded("https://projeto.supabase.co/rest/v1/profiles", {}),
    ).rejects.toThrow(/abortado pelo prazo/);
    // …e a transferência de objeto do Storage sobrevive com o teto dela.
    const response = await bounded(
      "https://projeto.supabase.co/storage/v1/object/media/foto.jpg",
      {},
    );
    expect(response.status).toBe(200);
    expect(
      isServerStorageTransferUrl(
        "https://projeto.supabase.co/storage/v1/render/image/foto.jpg",
      ),
    ).toBe(true);
    expect(
      isServerStorageTransferUrl("https://projeto.supabase.co/rest/v1/profiles"),
    ).toBe(false);
  });

  it("o signal do chamador continua valendo, combinado com o prazo", async () => {
    const caller = new AbortController();
    let seenSignal: AbortSignal | undefined;
    const fetchFn = ((_input: unknown, init?: RequestInit) => {
      seenSignal = init?.signal as AbortSignal;
      return new Promise<Response>((_resolve, reject) => {
        seenSignal?.addEventListener("abort", () =>
          reject(new Error("abortado")),
        );
      });
    }) as unknown as typeof fetch;

    const bounded = createServerSupabaseFetch({
      timeoutMs: 60_000,
      fetchFn,
    });
    const pending = bounded("https://projeto.supabase.co/rest/v1/profiles", {
      signal: caller.signal,
    });
    caller.abort();
    await expect(pending).rejects.toThrow(/abortado/);
    expect(seenSignal).not.toBe(caller.signal);
  });

  it("prazo inválido recusa na criação, antes de qualquer fetch", () => {
    for (const timeoutMs of [0, -1, Number.NaN]) {
      expect(() => createServerSupabaseFetch({ timeoutMs })).toThrow(
        /timeoutMs/,
      );
      expect(() => createServerSupabaseFetch({ storageTimeoutMs: timeoutMs })).toThrow(
        /storageTimeoutMs/,
      );
    }
  });

  it("withServerSupabaseFetch injeta o fetch limitado e preserva o resto", () => {
    const options = withServerSupabaseFetch({
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: "Bearer x" } },
    });
    expect(options.global.fetch).toBe(serverSupabaseFetch);
    expect(options.global.headers).toEqual({ Authorization: "Bearer x" });
    expect(options.auth).toEqual({
      autoRefreshToken: false,
      persistSession: false,
    });
    expect(withServerSupabaseFetch().global.fetch).toBe(serverSupabaseFetch);
  });

  it("withServerSupabaseFetch recusa global.fetch já declarado", () => {
    expect(() =>
      withServerSupabaseFetch({ global: { fetch: (async () => new Response()) as typeof fetch } }),
    ).toThrow(/global\.fetch already declared/);
  });
});

describe("edge functions: varredura de prazo do cliente Supabase (onda 24)", () => {
  it("todo createClient de produção passa por withServerSupabaseFetch (exceção: fixture de CI)", () => {
    const offenders: string[] = [];
    for (const file of productionFiles) {
      if (file === join(FUNCTIONS_ROOT, "_shared/supabaseFetch.ts")) continue;
      if (file === join(FUNCTIONS_ROOT, "ci-auth-fixture-session/index.ts")) {
        continue;
      }
      const source = read(file);
      const clients = count(source, "createClient(");
      if (clients === 0) continue;
      if (count(source, "withServerSupabaseFetch(") !== clients) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("a exceção da fixture de CI tem prazo próprio provado", () => {
    const fixture = read(
      join(FUNCTIONS_ROOT, "ci-auth-fixture-session/index.ts"),
    );
    expect(fixture).toContain("createBoundedAuthFetch()");
    const helper = read(
      join(FUNCTIONS_ROOT, "ci-auth-fixture-session/authUpstreamFetch.ts"),
    );
    expect(helper).toContain("CI_AUTH_UPSTREAM_TIMEOUT_MS = 10_000");
  });

  it("o JWKS remoto declara o prazo na criação (jose)", () => {
    const fixture = read(
      join(FUNCTIONS_ROOT, "ci-auth-fixture-session/index.ts"),
    );
    expect(fixture).toContain("createRemoteJWKSet(");
    expect(fixture).toContain("timeoutDuration: 5_000");
  });

  it("nenhum arquivo de produção declara global.fetch fora do helper e da fixture", () => {
    const allowed = new Set([
      join(FUNCTIONS_ROOT, "_shared/supabaseFetch.ts"),
      join(FUNCTIONS_ROOT, "ci-auth-fixture-session/index.ts"),
    ]);
    const offenders = productionFiles.filter(
      (file) =>
        !allowed.has(file) && /global:\s*\{[^}]*fetch/.test(read(file)),
    );
    expect(offenders).toEqual([]);
  });
});
