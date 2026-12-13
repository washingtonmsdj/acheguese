import { describe, expect, it, vi } from "vitest";
import {
  fetchImageDownload,
  MAX_IMAGE_DOWNLOAD_BYTES,
} from "./imageDownload";

describe("fetchImageDownload fail-closed", () => {
  it("refuses a backslash relative URL that browsers resolve cross-origin", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(
      fetchImageDownload("/\\evil.example.com/x.png", fetchImpl),
    ).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("fetches without credentials, refuses redirects and names by real mime", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(new Uint8Array([137, 80, 78, 71]), {
        status: 200,
        headers: { "content-type": "image/png" },
      }),
    );
    const result = await fetchImageDownload(
      "https://cdn.example.com/foto",
      fetchImpl,
    );
    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({
      credentials: "omit",
      redirect: "error",
    });
    expect(result?.extension).toBe("png");
    expect(result?.blob.type).toBe("image/png");
    expect(result?.blob.size).toBe(4);
  });

  it("refuses non-image and oversized bodies", async () => {
    const html = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("<script>1</script>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    );
    await expect(
      fetchImageDownload("https://cdn.example.com/foto.png", html),
    ).resolves.toBeNull();

    const big = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(new Uint8Array(MAX_IMAGE_DOWNLOAD_BYTES + 1), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      }),
    );
    await expect(
      fetchImageDownload("https://cdn.example.com/foto.jpg", big),
    ).resolves.toBeNull();
  });

  it("refuses a non-ok response instead of downloading the error page", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("not found", {
        status: 404,
        headers: { "content-type": "image/png" },
      }),
    );
    await expect(
      fetchImageDownload("https://cdn.example.com/foto.png", fetchImpl),
    ).resolves.toBeNull();
  });
});
