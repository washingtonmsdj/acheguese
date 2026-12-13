import { describe, expect, it, vi } from "vitest";
import {
  fetchWithoutRedirect,
  isBlockedPublicHost,
  readResponseBytesWithLimit,
  readResponseJsonWithLimit,
  readResponseTextWithLimit,
  requirePublicHttpsBaseUrl,
} from "../url_validation.ts";

describe("requirePublicHttpsBaseUrl (SSRF via env, fail-closed)", () => {
  it("aceita hostname público HTTPS e normaliza barra final", () => {
    expect(requirePublicHttpsBaseUrl("https://nominatim.openstreetmap.org/", "X"))
      .toBe("https://nominatim.openstreetmap.org");
    expect(requirePublicHttpsBaseUrl("https://routing.example.com/osrm/", "X"))
      .toBe("https://routing.example.com/osrm");
  });

  it.each([
    "http://nominatim.openstreetmap.org",
    "https://user:pass@nominatim.openstreetmap.org",
    "https://nominatim.openstreetmap.org:8443",
    "https://nominatim.openstreetmap.org/?q=1",
    "https://nominatim.openstreetmap.org/#frag",
    "https://localhost",
    "https://foo.localhost",
    "https://metadata.internal",
    "https://127.0.0.1",
    "https://169.254.169.254",
    "https://10.0.0.5",
    "https://[::1]",
    "https://[::ffff:7f00:1]",
    "not a url",
  ])("recusa %s", (value) => {
    expect(() => requirePublicHttpsBaseUrl(value, "X")).toThrow();
  });

  it("isBlockedPublicHost separa público de interno", () => {
    expect(isBlockedPublicHost("api.example.com")).toBe(false);
    expect(isBlockedPublicHost("host.corp")).toBe(true);
    expect(isBlockedPublicHost("192.168.0.1")).toBe(true);
  });
});

describe("fetchWithoutRedirect (SSRF por redirect)", () => {
  it("recusa 3xx sem seguir para o Location", async () => {
    const fetchFn = vi.fn(async () =>
      new Response(null, { status: 302, headers: { location: "https://169.254.169.254/" } })
    );
    await expect(
      fetchWithoutRedirect("https://nominatim.openstreetmap.org/search", {}, fetchFn as typeof fetch),
    ).rejects.toThrow("redirect refused");
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0][1]).toMatchObject({ redirect: "manual" });
  });

  it("devolve resposta direta 200", async () => {
    const fetchFn = vi.fn(async () => new Response("[]", { status: 200 }));
    const response = await fetchWithoutRedirect(
      "https://nominatim.openstreetmap.org/search",
      {},
      fetchFn as typeof fetch,
    );
    expect(response.status).toBe(200);
  });
});

describe("fetchWithoutRedirect timeout + teto de corpo (onda 6)", () => {
  it("timeoutMs vira signal de abort combinado com o do chamador", async () => {
    const fetchFn = vi.fn(async () => new Response("{}", { status: 200 }));
    const caller = new AbortController();
    await fetchWithoutRedirect(
      "https://api.example.com/x",
      { signal: caller.signal },
      fetchFn as typeof fetch,
      { timeoutMs: 5_000 },
    );
    const init = fetchFn.mock.calls[0][1] as RequestInit;
    expect(init.redirect).toBe("manual");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.signal).not.toBe(caller.signal);
  });

  it("lê corpo dentro do teto e recusa acima dele sem truncar", async () => {
    await expect(
      readResponseTextWithLimit(new Response("abc", { status: 200 }), 3),
    ).resolves.toBe("abc");
    await expect(
      readResponseTextWithLimit(new Response("abcd", { status: 200 }), 3),
    ).rejects.toThrow("too large");
  });

  it("recusa pelo content-length declarado antes de ler", async () => {
    const response = new Response("x", {
      status: 200,
      headers: { "content-length": "999999" },
    });
    await expect(readResponseTextWithLimit(response, 1024)).rejects.toThrow(
      "too large",
    );
  });

  it("bytes com teto: devolve os bytes exatos dentro do teto", async () => {
    const bytes = await readResponseBytesWithLimit(
      new Response(new Uint8Array([1, 2, 3, 255]), { status: 200 }),
      4,
    );
    expect(Array.from(bytes)).toEqual([1, 2, 3, 255]);
  });

  it("bytes com teto: recusa stream acima do teto sem devolver parcial", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(600));
        controller.enqueue(new Uint8Array(600));
        controller.close();
      },
    });
    await expect(
      readResponseBytesWithLimit(new Response(stream, { status: 200 }), 1024),
    ).rejects.toThrow("too large");
  });

  it("bytes com teto: recusa pelo content-length declarado", async () => {
    const response = new Response("x", {
      status: 200,
      headers: { "content-length": "10485761" },
    });
    await expect(readResponseBytesWithLimit(response, 1024)).rejects.toThrow(
      "too large",
    );
  });

  it("json com teto parseia o legítimo e recusa o gigante", async () => {
    await expect(
      readResponseJsonWithLimit(
        new Response('{"ok":true}', { status: 200 }),
        1024,
      ),
    ).resolves.toEqual({ ok: true });
    await expect(
      readResponseJsonWithLimit(
        new Response(`{"x":"${"a".repeat(2048)}"}`, { status: 200 }),
        1024,
      ),
    ).rejects.toThrow("too large");
  });
});
