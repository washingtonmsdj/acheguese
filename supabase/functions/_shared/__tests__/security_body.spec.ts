import { describe, expect, it } from "vitest";
import { readJsonBody, readTextBody } from "../security.ts";

// security.ts é módulo Deno: jsonResponse consulta Deno.env em tempo de
// chamada. No vitest (Node) instalamos um stub mínimo antes dos testes.
(globalThis as unknown as { Deno: unknown }).Deno = {
  env: { get: () => undefined },
};

const URL_TEST = "http://localhost/fn";

function jsonRequest(body: string): Request {
  return new Request(URL_TEST, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

function chunkedRequest(
  chunks: Uint8Array[],
  contentType = "application/json",
): Request {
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
  return new Request(URL_TEST, {
    method: "POST",
    headers: { "content-type": contentType },
    body: stream,
    // undici exige duplex pra corpo em stream
    duplex: "half",
  } as RequestInit);
}

describe("readJsonBody (corpo de requisição com teto durante o stream)", () => {
  it("aceita JSON válido dentro do teto", async () => {
    const result = await readJsonBody<{ a: number }>(
      jsonRequest('{"a":1}'),
      { maxBytes: 4096 },
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toEqual({ a: 1 });
  });

  it("recusa Content-Length declarado acima do teto (413)", async () => {
    const result = await readJsonBody(jsonRequest("x".repeat(5000)), {
      maxBytes: 4096,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(413);
  });

  it("recusa stream chunked acima do teto SEM ler o corpo inteiro", async () => {
    // Stream "infinito": se a leitura fosse req.text(), este teste nunca
    // terminaria (ou leria até a memória acabar). Com teto durante o
    // stream, a leitura cancela logo após o estouro.
    let pulls = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(new Uint8Array(1024).fill(97));
      },
    });
    const req = new Request(URL_TEST, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit);

    const result = await readJsonBody(req, { maxBytes: 4096 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(413);
    // 4 chunks enchem o teto; o 5º estoura e cancela. Margem pra
    // prefetch do runtime, mas nunca a leitura completa.
    expect(pulls).toBeLessThanOrEqual(8);
  });

  it("aceita stream chunked exatamente no teto", async () => {
    const payload = `{"a":"${"x".repeat(4088)}"}`;
    const bytes = new TextEncoder().encode(payload);
    expect(bytes.byteLength).toBe(4096);
    const result = await readJsonBody<{ a: string }>(
      chunkedRequest([bytes.subarray(0, 2000), bytes.subarray(2000)]),
      { maxBytes: 4096 },
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.a).toHaveLength(4088);
  });

  it("JSON inválido dentro do teto vira 400, não 500", async () => {
    const result = await readJsonBody(jsonRequest("{oops"), {
      maxBytes: 4096,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(400);
  });

  it("Content-Type não-JSON vira 415", async () => {
    const req = new Request(URL_TEST, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "hello",
    });
    const result = await readJsonBody(req, { maxBytes: 4096 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(415);
  });

  it("sem Content-Type vira 415", async () => {
    const req = new Request(URL_TEST, {
      method: "POST",
      body: new TextEncoder().encode('{"a":1}'),
    });
    const result = await readJsonBody(req, { maxBytes: 4096 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(415);
  });

  it("Content-Type que só contém application/json como substring vira 415", async () => {
    const req = new Request(URL_TEST, {
      method: "POST",
      headers: { "content-type": "text/application/json" },
      body: '{"a":1}',
    });
    const result = await readJsonBody(req, { maxBytes: 4096 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(415);
  });

  it("aceita application/json com charset e sufixo +json", async () => {
    for (const contentType of [
      "application/json; charset=utf-8",
      "application/vnd.api+json",
    ]) {
      const req = new Request(URL_TEST, {
        method: "POST",
        headers: { "content-type": contentType },
        body: '{"a":1}',
      });
      const result = await readJsonBody<{ a: number }>(req, {
        maxBytes: 4096,
      });
      expect(result.ok).toBe(true);
    }
  });

  it("Content-Length inválido vira 400", async () => {
    // undici descarta content-length manual; a guarda declarada é
    // exercida pelo teste do 413 acima (string body gera o header).
    // Aqui garantimos que corpo vazio não é aceito como JSON.
    const req = new Request(URL_TEST, {
      method: "POST",
      headers: { "content-type": "application/json" },
    });
    const result = await readJsonBody(req, { maxBytes: 4096 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(400);
  });
});

describe("readTextBody (webhooks: corpo cru com o mesmo teto)", () => {
  it("devolve o corpo cru dentro do teto, byte a byte", async () => {
    const raw = '{"type":"invoice.paid","data":{"id":"in_123"}}';
    const req = new Request(URL_TEST, { method: "POST", body: raw });
    const result = await readTextBody(req, { maxBytes: 4096 });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toBe(raw);
  });

  it("conta BYTES utf-8, não caracteres: multibyte acima do teto é 413", async () => {
    // 'é' = 2 bytes: 3000 caracteres = 6000 bytes > 4096.
    const req = chunkedRequest(
      [new TextEncoder().encode("é".repeat(3000))],
      "text/plain",
    );
    const result = await readTextBody(req, { maxBytes: 4096 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.response.status).toBe(413);
  });

  it("multibyte fatiado no meio do caractere decodifica certo", async () => {
    const bytes = new TextEncoder().encode("assinatura-é-válida");
    // Corta no meio do 'é' (bytes 11-12): decode só no fim, sobre o
    // buffer mesclado — nunca por chunk.
    const req = chunkedRequest(
      [bytes.subarray(0, 12), bytes.subarray(12)],
      "text/plain",
    );
    const result = await readTextBody(req, { maxBytes: 4096 });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toBe("assinatura-é-válida");
  });
});
