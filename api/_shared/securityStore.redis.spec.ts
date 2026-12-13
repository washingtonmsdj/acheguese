import { afterEach, describe, expect, it, vi } from "vitest";

// O caminho Redis de securityStore.ts lê UPSTASH_* na importação do módulo:
// cada teste sobe o módulo de novo (resetModules) com env e fetch stubados —
// nenhum acesso real de rede. O que está em prova é a leitura limitada da
// resposta do Redis (onda 13): o teto de 64 KB vale DURANTE o stream, não
// depois de response.text() materializar o corpo inteiro.
const REDIS_URL = "https://redis.example.com";
const CAP_BYTES = 64 * 1024;

async function loadStore(fetchImpl: unknown) {
  vi.resetModules();
  vi.stubEnv("UPSTASH_REDIS_REST_URL", REDIS_URL);
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token-de-teste");
  vi.stubGlobal("fetch", fetchImpl);
  return import("./securityStore");
}

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("securityStore (caminho Redis): resposta limitada durante o stream", () => {
  it("caminho feliz: result null vira 0 e timestamp futuro vira restante > 0", async () => {
    const store = await loadStore(vi.fn(async () => jsonResponse({ result: null })));
    await expect(store.getAuthBackoffRemainingMs("principal-a")).resolves.toBe(0);

    const future = String(Date.now() + 60_000);
    const store2 = await loadStore(vi.fn(async () => jsonResponse({ result: future })));
    await expect(store2.getAuthBackoffRemainingMs("principal-b")).resolves.toBeGreaterThan(0);
  });

  it("recusa Content-Length declarado acima do teto SEM ler o corpo", async () => {
    let pulls = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(new Uint8Array(1024).fill(97));
      },
    });
    const response = new Response(stream, {
      status: 200,
      headers: {
        "content-type": "application/json",
        "content-length": String(CAP_BYTES + 1),
      },
    });
    const store = await loadStore(vi.fn(async () => response));
    await expect(store.clearAuthFailures("principal-c")).rejects.toThrow(
      "Redis response exceeds size limit",
    );
    // A maquinaria do stream faz 1 pull de prefetch ao montar a Response;
    // o código não chama read() nenhum — a recusa é só pelo header.
    expect(pulls).toBeLessThanOrEqual(1);
  });

  it("recusa stream chunked acima do teto SEM ler o corpo inteiro", async () => {
    // Stream "infinito" de chunks de 32 KB: com response.text() este teste
    // nunca terminaria; com teto durante o stream, cancela logo no estouro.
    let pulls = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(new Uint8Array(32 * 1024).fill(97));
      },
    });
    const response = new Response(stream, {
      status: 200,
      headers: { "content-type": "application/json" },
    });
    const store = await loadStore(vi.fn(async () => response));
    await expect(store.clearAuthFailures("principal-d")).rejects.toThrow(
      "Redis response exceeds size limit",
    );
    // 2 chunks enchem o teto (64 KB exatos passam); o 3º read estoura e
    // cancela — 3 reads + 1 pull de prefetch da maquinaria do stream.
    expect(pulls).toBeLessThanOrEqual(4);
  });

  it("aceita corpo exatamente no teto", async () => {
    const skeleton = JSON.stringify({ result: null, pad: "" });
    const pad = "x".repeat(CAP_BYTES - skeleton.length);
    const body = JSON.stringify({ result: null, pad });
    expect(new TextEncoder().encode(body).byteLength).toBe(CAP_BYTES);
    const store = await loadStore(
      vi.fn(
        async () =>
          new Response(body, {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    await expect(store.getAuthBackoffRemainingMs("principal-e")).resolves.toBe(0);
  });

  it("decodifica caractere multibyte fatiado entre chunks", async () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ error: "limité" }));
    const idx = bytes.indexOf(0xc3); // primeiro byte do 'é' (0xC3 0xA9)
    expect(idx).toBeGreaterThan(-1);
    const chunks = [bytes.slice(0, idx + 1), bytes.slice(idx + 1)];
    let index = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (index >= chunks.length) {
          controller.close();
          return;
        }
        controller.enqueue(chunks[index]);
        index += 1;
      },
    });
    const response = new Response(stream, {
      status: 200,
      headers: { "content-type": "application/json" },
    });
    const store = await loadStore(vi.fn(async () => response));
    await expect(store.clearAuthFailures("principal-f")).rejects.toThrow(
      "Redis command error: limité",
    );
  });
});
