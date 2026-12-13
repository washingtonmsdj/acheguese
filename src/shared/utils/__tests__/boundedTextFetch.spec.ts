import { describe, expect, it, vi } from "vitest";
import {
  BoundedJsonFetchError,
  fetchTextBounded,
} from "../boundedJsonFetch";

describe("fetchTextBounded fail-closed", () => {
  it("fetches text without credentials and refuses redirects", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("ABC:1\nDEF:2", {
        status: 200,
        headers: { "content-type": "text/plain;charset=UTF-8" },
      }),
    );
    const result = await fetchTextBounded(
      "https://api.pwnedpasswords.com/range/AAAAA",
      { fetchImpl },
    );
    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({
      credentials: "omit",
      redirect: "error",
    });
    expect(result).toEqual({ ok: true, status: 200, text: "ABC:1\nDEF:2" });
  });

  it("returns ok:false without reading the body of an error status", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("unavailable", {
        status: 503,
        headers: { "content-type": "text/plain" },
      }),
    );
    await expect(
      fetchTextBounded("https://api.pwnedpasswords.com/range/AAAAA", {
        fetchImpl,
      }),
    ).resolves.toEqual({ ok: false, status: 503, text: null });
  });

  it("refuses a non-text body served with status 200", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ erro: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    await expect(
      fetchTextBounded("https://api.pwnedpasswords.com/range/AAAAA", {
        fetchImpl,
      }),
    ).rejects.toBeInstanceOf(BoundedJsonFetchError);
  });

  it("refuses bodies over the cap, declared or streamed", async () => {
    const declared = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("x", {
        status: 200,
        headers: {
          "content-type": "text/plain",
          "content-length": "513",
        },
      }),
    );
    await expect(
      fetchTextBounded("https://example.com/range", {
        fetchImpl: declared,
        maxBytes: 512,
      }),
    ).rejects.toMatchObject({ code: "too_large" });

    const streamed = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(new Uint8Array(513), {
        status: 200,
        headers: { "content-type": "text/plain" },
      }),
    );
    await expect(
      fetchTextBounded("https://example.com/range", {
        fetchImpl: streamed,
        maxBytes: 512,
      }),
    ).rejects.toMatchObject({ code: "too_large" });
  });
});
