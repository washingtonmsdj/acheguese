import { describe, expect, it, vi } from "vitest";
import {
  BoundedJsonFetchError,
  fetchJsonBounded,
  MAX_EXTERNAL_JSON_BYTES,
  readBoundedResponseText,
} from "../boundedJsonFetch";

const jsonResponse = (body: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });

describe("fetchJsonBounded fail-closed", () => {
  it("fetches without credentials and refuses redirects", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ ok: true }));
    const result = await fetchJsonBounded<{ ok: boolean }>(
      "https://viacep.com.br/ws/01001000/json/",
      { fetchImpl },
    );
    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({
      credentials: "omit",
      redirect: "error",
    });
    expect(result).toEqual({ ok: true, status: 200, data: { ok: true } });
  });

  it("returns ok:false without parsing the body of an error status", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response("<html>erro</html>", {
          status: 502,
          headers: { "content-type": "text/html" },
        }),
      );
    await expect(
      fetchJsonBounded("https://ipapi.co/json/", { fetchImpl }),
    ).resolves.toEqual({ ok: false, status: 502, data: null });
  });

  it("refuses a non-JSON body served with status 200", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response("<script>1</script>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
      );
    await expect(
      fetchJsonBounded("https://ipwho.is/", { fetchImpl }),
    ).rejects.toBeInstanceOf(BoundedJsonFetchError);
  });

  it("refuses bodies over the cap, declared or streamed", async () => {
    const declared = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        { a: 1 },
        {
          headers: {
            "content-type": "application/json",
            "content-length": String(MAX_EXTERNAL_JSON_BYTES + 1),
          },
        },
      ),
    );
    await expect(
      fetchJsonBounded("https://example.com/a", { fetchImpl: declared }),
    ).rejects.toMatchObject({ code: "too_large" });

    const streamed = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(
          new Uint8Array(MAX_EXTERNAL_JSON_BYTES + 1),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
    await expect(
      fetchJsonBounded("https://example.com/b", {
        fetchImpl: streamed,
        maxBytes: MAX_EXTERNAL_JSON_BYTES,
      }),
    ).rejects.toMatchObject({ code: "too_large" });
  });

  it("accepts structured +json types such as application/geo+json", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ type: "FeatureCollection" }), {
        status: 200,
        headers: { "content-type": "application/geo+json" },
      }),
    );
    await expect(
      fetchJsonBounded("https://example.com/boundary", { fetchImpl }),
    ).resolves.toMatchObject({ ok: true, data: { type: "FeatureCollection" } });
  });

  it("refuses invalid JSON instead of returning it raw", async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response("{quebrado", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    await expect(
      fetchJsonBounded("https://example.com/c", { fetchImpl }),
    ).rejects.toMatchObject({ code: "invalid_json" });
  });

  it("propaga o sinal do chamador combinado com o timeout (onda 17)", async () => {
    const controller = new AbortController();
    let seenSignal: AbortSignal | undefined;
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(
      async (_input, init) => {
        seenSignal = init?.signal ?? undefined;
        return jsonResponse({ ok: true });
      },
    );
    await fetchJsonBounded("https://ipapi.co/json/", {
      fetchImpl,
      signal: controller.signal,
    });
    expect(seenSignal).toBeInstanceOf(AbortSignal);
    expect(seenSignal?.aborted).toBe(false);
    controller.abort();
    expect(seenSignal?.aborted).toBe(true);
  });

  it("sem sinal do chamador, mantém o timeout próprio (onda 17)", async () => {
    let seenSignal: AbortSignal | undefined;
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(
      async (_input, init) => {
        seenSignal = init?.signal ?? undefined;
        return jsonResponse({ ok: true });
      },
    );
    await fetchJsonBounded("https://ipapi.co/json/", { fetchImpl });
    expect(seenSignal).toBeInstanceOf(AbortSignal);
    expect(seenSignal?.aborted).toBe(false);
  });
});

describe("readBoundedResponseText (onda 17)", () => {
  it("lê corpo dentro do teto e decodifica UTF-8 fatiado", async () => {
    const response = new Response("localização ✓", { status: 200 });
    await expect(readBoundedResponseText(response, 1024)).resolves.toBe(
      "localização ✓",
    );
  });

  it("recusa Content-Length declarado acima do teto sem ler", async () => {
    const response = new Response("x".repeat(64), {
      status: 200,
      headers: { "content-length": "64" },
    });
    await expect(readBoundedResponseText(response, 16)).rejects.toMatchObject({
      code: "too_large",
    });
  });

  it("recusa stream chunked infinito acima do teto com poucas leituras", async () => {
    let pulls = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(new TextEncoder().encode("x".repeat(32)));
      },
    });
    const response = new Response(stream, { status: 200 });
    await expect(readBoundedResponseText(response, 64)).rejects.toMatchObject({
      code: "too_large",
    });
    expect(pulls).toBeLessThanOrEqual(8);
  });
});
