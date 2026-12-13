import { describe, expect, it } from "vitest";

import {
  AI_VISION_REQUEST_LIMITS,
  dataUrlToImageBytes,
  fetchFollowingAllowedRedirects,
  hasAllowedTextMessages,
  hasAllowedToolSchema,
  isAllowedImageReference,
  isAllowedReplicateImageReference,
  isAllowedTryOnProductImageReference,
  jsonByteLength,
} from "../requestGuards.ts";

describe("AI request guards", () => {
  it("validates JSON payload byte length", () => {
    expect(jsonByteLength({ value: "abc" })).toBeGreaterThan(0);
  });

  it("accepts only safe image references", () => {
    expect(isAllowedImageReference("https://cdn.example.com/image.webp")).toBe(true);
    expect(isAllowedImageReference("data:image/png;base64,aGVsbG8=")).toBe(true);

    expect(isAllowedImageReference("http://cdn.example.com/image.webp")).toBe(false);
    expect(isAllowedImageReference("https://localhost/image.webp")).toBe(false);
    expect(isAllowedImageReference("https://127.0.0.1/image.webp")).toBe(false);
    expect(isAllowedImageReference("https://192.168.0.10/image.webp")).toBe(false);
    expect(isAllowedImageReference("javascript:alert(1)")).toBe(false);
    expect(isAllowedImageReference("data:text/html;base64,PGgxPkJvb208L2gxPg==")).toBe(false);
    expect(isAllowedImageReference(`https://cdn.example.com/${"a".repeat(AI_VISION_REQUEST_LIMITS.maxImageReferenceChars)}`)).toBe(false);
  });

  it("accepts try-on product images only from the user's Supabase storage input path", () => {
    const supabaseUrl = "https://project-ref.supabase.co";
    const userId = "8b40dc30-7b62-48d6-8ec9-0dfae9f8c30e";
    const validUrl =
      `${supabaseUrl}/storage/v1/object/public/tryon/${userId}/inputs/product.webp`;

    expect(isAllowedTryOnProductImageReference(validUrl, userId, supabaseUrl)).toBe(true);
    expect(
      isAllowedTryOnProductImageReference(
        `https://cdn.example.com/storage/v1/object/public/tryon/${userId}/inputs/product.webp`,
        userId,
        supabaseUrl,
      ),
    ).toBe(false);
    expect(
      isAllowedTryOnProductImageReference(
        `${supabaseUrl}/storage/v1/object/public/tryon/other-user/inputs/product.webp`,
        userId,
        supabaseUrl,
      ),
    ).toBe(false);
    expect(
      isAllowedTryOnProductImageReference(
        `${supabaseUrl}/storage/v1/object/public/tryon/${userId}/outputs/product.webp`,
        userId,
        supabaseUrl,
      ),
    ).toBe(false);
    expect(isAllowedTryOnProductImageReference("data:image/png;base64,aGVsbG8=", userId, supabaseUrl)).toBe(false);
  });

  it("blocks SSRF image hosts: IP literal, internal suffix, credentials, odd port", () => {
    const blocked = [
      "https://169.254.169.254/latest/meta-data/", // metadata link-local
      "https://2130706433/image.webp", // 127.0.0.1 decimal (parser normaliza)
      "https://0x7f000001/image.webp", // hex
      "https://100.64.0.1/image.webp", // CGNAT
      "https://8.8.8.8/image.webp", // IP público literal também não é CDN
      "https://[::1]/image.webp",
      "https://[::ffff:127.0.0.1]/image.webp", // IPv4-mapeado
      "https://[fe80::1]/image.webp", // link-local v6
      "https://[fd00::1]/image.webp", // ULA
      "https://localhost./image.webp", // ponto final
      "https://api.localhost/image.webp",
      "https://printer.local/image.webp",
      "https://db.internal/image.webp",
      "https://user:pass@cdn.example.com/image.webp", // credencial embutida
      "https://cdn.example.com:8443/image.webp", // porta fora da padrão
      "https://cdn.example.com:22/image.webp",
    ];
    for (const url of blocked) {
      expect(isAllowedImageReference(url), url).toBe(false);
    }
    expect(isAllowedImageReference("https://cdn.example.com:443/image.webp")).toBe(true);
  });

  it("accepts generated images only from the Replicate delivery host", () => {
    expect(isAllowedReplicateImageReference("https://replicate.delivery/x/y.png")).toBe(true);
    expect(isAllowedReplicateImageReference("https://pbxt.replicate.delivery/x/y.png")).toBe(true);
    expect(isAllowedReplicateImageReference("https://replicate.delivery.evil.com/y.png")).toBe(false);
    expect(isAllowedReplicateImageReference("https://evilreplicate.delivery/y.png")).toBe(false);
    expect(isAllowedReplicateImageReference("https://cdn.example.com/y.png")).toBe(false);
    expect(isAllowedReplicateImageReference("data:image/png;base64,aGVsbG8=")).toBe(false);
  });

  it("revalidates every redirect hop against the allowlist before fetching", async () => {
    const storage = "https://project-ref.supabase.co/storage/v1/object/public/tryon/u/inputs/a.webp";
    const isAllowed = (candidate: string) =>
      candidate.startsWith("https://project-ref.supabase.co/storage/");

    // Redirect allowlisted -> interno: recusado SEM buscar o destino.
    const fetched: string[] = [];
    const evilFetch = (async (input: string) => {
      fetched.push(String(input));
      return new Response(null, {
        status: 302,
        headers: { location: "https://169.254.169.254/latest/meta-data/" },
      });
    }) as typeof fetch;
    await expect(fetchFollowingAllowedRedirects(storage, isAllowed, {}, evilFetch))
      .rejects.toThrow(/allowlist/);
    expect(fetched).toEqual([storage]);

    // Redirect relativo dentro da allowlist: segue e devolve a resposta.
    let calls = 0;
    const okFetch = (async () => {
      calls++;
      return calls === 1
        ? new Response(null, { status: 302, headers: { location: "/storage/v1/object/public/tryon/u/inputs/b.webp" } })
        : new Response("img", { status: 200 });
    }) as typeof fetch;
    const response = await fetchFollowingAllowedRedirects(storage, isAllowed, {}, okFetch);
    expect(response.status).toBe(200);
    expect(calls).toBe(2);

    // Loop de redirect: teto de saltos.
    const loopFetch = (async () =>
      new Response(null, { status: 302, headers: { location: storage } })) as typeof fetch;
    await expect(fetchFollowingAllowedRedirects(storage, isAllowed, {}, loopFetch))
      .rejects.toThrow(/Redirects demais/);
  });

  it("decodes only allowed image data URLs", () => {
    const decoded = dataUrlToImageBytes("data:image/jpg;base64,aGVsbG8=");

    expect(decoded.mime).toBe("image/jpeg");
    expect(decoded.bytes).toEqual(Uint8Array.from([104, 101, 108, 108, 111]));
    expect(() => dataUrlToImageBytes("data:text/html;base64,PGgxPkJvb208L2gxPg==")).toThrow();
  });

  it("validates text messages", () => {
    expect(hasAllowedTextMessages([{ role: "user", content: "texto" }])).toBe(true);
    expect(hasAllowedTextMessages([{ role: "assistant", content: [{ type: "text", text: "ok" }] }])).toBe(true);

    expect(hasAllowedTextMessages([{ role: "developer", content: "texto" }])).toBe(false);
    expect(hasAllowedTextMessages([{ role: "user" }])).toBe(false);
    expect(hasAllowedTextMessages([null])).toBe(false);
  });

  it("validates tool schema shape", () => {
    expect(hasAllowedToolSchema(undefined)).toBe(true);
    expect(hasAllowedToolSchema({ name: "extract_food_item", parameters: { type: "object" } })).toBe(true);

    expect(hasAllowedToolSchema({ name: "bad name", parameters: { type: "object" } })).toBe(false);
    expect(hasAllowedToolSchema({ name: "tool", parameters: [] })).toBe(false);
    expect(hasAllowedToolSchema({ name: "tool" })).toBe(false);
  });
});
