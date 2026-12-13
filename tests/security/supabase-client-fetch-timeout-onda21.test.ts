import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  SUPABASE_CLIENT_FETCH_TIMEOUT_MS,
  createSupabaseApiKeySafeFetch,
} from "../../src/integrations/supabase/apiKeySafeFetch.ts";

// Onda 21: as chamadas do cliente Supabase do navegador (PostgREST, Auth,
// Storage e Functions) passam pelo fetch global do createClient — e esse
// fetch não tinha prazo nenhum. A fábrica createSupabaseApiKeySafeFetch só
// corrigia o header Authorization das chaves novas e, para chave legada,
// devolvia o fetch cru sem wrapper. Um upstream que aceita a conexão e
// nunca responde pendurava a chamada até o teto da plataforma. A correção
// dá prazo por construção na fábrica, nos dois formatos de chave.

const CLIENT_FILE = "src/integrations/supabase/supabase.ts";
const FACTORY_FILE = "src/integrations/supabase/apiKeySafeFetch.ts";

const read = (path: string) => readFileSync(path, "utf8");

function listProductionFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      files.push(...listProductionFiles(full));
    } else if (
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.endsWith(".spec.ts") &&
      !entry.name.endsWith(".test.ts") &&
      entry.name !== "types.generated.ts"
    ) {
      files.push(full);
    }
  }
  return files;
}

function hangingFetch(calls: Array<{ init?: RequestInit }>): typeof fetch {
  return ((_input: unknown, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      calls.push({ init });
      const signal = init?.signal;
      if (!signal) {
        reject(new Error("chamada sem signal"));
        return;
      }
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      });
    })) as typeof fetch;
}

function captureFetch() {
  const calls: Array<{ input: unknown; init?: RequestInit }> = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    calls.push({ input, init });
    return new Response("{}", {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { calls, fetchImpl };
}

const publishableKey = ["sb", "publishable", "fixture"].join("_");
const legacyKey = "eyJhbGciOiJIUzI1NiJ9.legacy";

describe("cliente Supabase: prazo do fetch global (onda 21)", () => {
  it("a constante de prazo é declarada e generosa para upload", () => {
    expect(SUPABASE_CLIENT_FETCH_TIMEOUT_MS).toBe(120_000);
  });

  it("chave nova: chamada sem signal ganha signal com prazo", async () => {
    const { calls, fetchImpl } = captureFetch();
    const safeFetch = createSupabaseApiKeySafeFetch(publishableKey, fetchImpl);

    await safeFetch("https://project.supabase.co/rest/v1/profiles");

    expect(calls).toHaveLength(1);
    expect(calls[0].init?.signal).toBeInstanceOf(AbortSignal);
    expect(calls[0].init?.signal?.aborted).toBe(false);
  });

  it("chave nova: upstream que nunca responde estoura o prazo declarado", async () => {
    const calls: Array<{ init?: RequestInit }> = [];
    const safeFetch = createSupabaseApiKeySafeFetch(
      publishableKey,
      hangingFetch(calls),
      25,
    );

    await expect(
      safeFetch("https://project.supabase.co/rest/v1/profiles"),
    ).rejects.toMatchObject({ name: "TimeoutError" });
    expect(calls).toHaveLength(1);
  });

  it("chave legada: também ganha prazo, sem reescrever o header", async () => {
    const calls: Array<{ init?: RequestInit }> = [];
    const safeFetch = createSupabaseApiKeySafeFetch(
      legacyKey,
      hangingFetch(calls),
      25,
    );

    await expect(
      safeFetch("https://project.supabase.co/auth/v1/token", {
        headers: {
          apikey: legacyKey,
          Authorization: `Bearer ${legacyKey}`,
        },
      }),
    ).rejects.toMatchObject({ name: "TimeoutError" });

    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get("Authorization")).toBe(`Bearer ${legacyKey}`);
  });

  it("signal do chamador continua valendo junto do prazo", async () => {
    const calls: Array<{ init?: RequestInit }> = [];
    const safeFetch = createSupabaseApiKeySafeFetch(
      publishableKey,
      hangingFetch(calls),
      60_000,
    );
    const controller = new AbortController();
    const pending = safeFetch("https://project.supabase.co/rest/v1/profiles", {
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(new Error("cancelado pelo chamador")), 5);

    await expect(pending).rejects.toThrow("cancelado pelo chamador");
  });

  it("prazo inválido recusa na criação, antes de qualquer fetch", () => {
    const { fetchImpl } = captureFetch();
    for (const invalid of [0, -1, Number.NaN]) {
      expect(() =>
        createSupabaseApiKeySafeFetch(publishableKey, fetchImpl, invalid),
      ).toThrow();
    }
  });

  it("a fábrica aplica o prazo por construção, sem retorno cru", () => {
    const source = read(FACTORY_FILE);
    expect(source).toContain("SUPABASE_CLIENT_FETCH_TIMEOUT_MS");
    expect(source).toContain("AbortSignal.timeout");
    expect(source).toContain("AbortSignal.any");
    // O retorno cru é `return baseFetch;` (a função em si, sem chamada);
    // chamar baseFetch(...) com o signal de prazo é o comportamento certo.
    expect(source).not.toContain("return baseFetch;");
  });

  it("o cliente principal usa a fábrica como fetch global", () => {
    const source = read(CLIENT_FILE);
    expect(source).toContain("fetch: createSupabaseApiKeySafeFetch(");
  });

  it("só o cliente principal chama createClient em src/", () => {
    const offenders = listProductionFiles("src").filter((file) => {
      const source = read(file);
      return source.includes("createClient(") || source.includes("createClient<");
    });
    expect(offenders).toEqual([CLIENT_FILE]);
  });
});
