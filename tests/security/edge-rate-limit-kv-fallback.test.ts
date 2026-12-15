import { afterEach, describe, expect, it, vi } from "vitest";

// Buraco corrigido (leitura acheg-deno-kv-ratelimit-leitura.md):
// 1. KV abre mas kv.get/commit lanca -> excecao subia ao handler (500
//    nao declarado, sem 429, sem fallback). Agora cai para a memoria.
// 2. _kvPromise cacheava null para sempre: falha transitoria virava
//    permanente na instancia. Agora reabre apos cooldown de 60s.

type Entry = { count: number; resetAt: number };

function fakeKv(store = new Map<string, Entry>()) {
  return {
    store,
    get: vi.fn(async (key: string[]) => ({
      key,
      value: store.get(key.join("/")) ?? null,
      versionstamp: "v1",
    })),
    atomic: vi.fn(() => {
      let pending: [string, Entry] | null = null;
      const tx = {
        check: () => tx,
        set: (key: string[], value: Entry) => {
          pending = [key.join("/"), value];
          return tx;
        },
        commit: async () => {
          if (pending) store.set(pending[0], pending[1]);
          return { ok: true, versionstamp: "v2" };
        },
      };
      return tx;
    }),
  };
}

async function loadModule(openKv: () => Promise<unknown>) {
  vi.resetModules();
  Object.assign(globalThis, {
    Deno: { env: { get: () => undefined }, openKv },
  });
  return import("../../supabase/functions/_shared/security.ts");
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("rate limit — falha de operacao do KV cai para memoria", () => {
  it("kv.get lancando nao propaga: conta em memoria e fecha no limite", async () => {
    const kv = fakeKv();
    kv.get.mockRejectedValue(new Error("kv get falhou"));
    const { checkRateLimit } = await loadModule(async () => kv);

    expect((await checkRateLimit("kv-get", 2, 60_000)).allowed).toBe(true);
    expect((await checkRateLimit("kv-get", 2, 60_000)).allowed).toBe(true);
    expect((await checkRateLimit("kv-get", 2, 60_000)).allowed).toBe(false);
    // Dentro do cooldown nao tenta o KV de novo a cada requisicao.
    expect(kv.get).toHaveBeenCalledTimes(1);
  });

  it("commit lancando nao propaga: conta em memoria", async () => {
    const kv = fakeKv();
    kv.atomic.mockImplementation(() => {
      const tx = {
        check: () => tx,
        set: () => tx,
        commit: async () => {
          throw new Error("kv commit falhou");
        },
      };
      return tx;
    });
    const { checkRateLimit } = await loadModule(async () => kv);

    expect((await checkRateLimit("kv-commit", 1, 60_000)).allowed).toBe(true);
    expect((await checkRateLimit("kv-commit", 1, 60_000)).allowed).toBe(false);
  });

  it("openKv falhando nao cacheia null para sempre: reabre apos cooldown", async () => {
    const kv = fakeKv();
    const openKv = vi
      .fn()
      .mockRejectedValueOnce(new Error("KV indisponivel"))
      .mockResolvedValue(kv);
    const { checkRateLimit } = await loadModule(openKv);

    // Primeira chamada: memoria (openKv falhou).
    expect((await checkRateLimit("kv-retry", 5, 60_000)).allowed).toBe(true);
    expect(openKv).toHaveBeenCalledTimes(1);
    // Dentro do cooldown: nao reabre.
    expect((await checkRateLimit("kv-retry", 5, 60_000)).allowed).toBe(true);
    expect(openKv).toHaveBeenCalledTimes(1);

    // Passado o cooldown, reabre e o contador passa a ser o do KV.
    const realNow = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(realNow + 61_000);
    expect((await checkRateLimit("kv-retry", 5, 60_000)).allowed).toBe(true);
    expect(openKv).toHaveBeenCalledTimes(2);
    expect(kv.store.get("ratelimit/kv-retry")?.count).toBe(1);
  });
});
