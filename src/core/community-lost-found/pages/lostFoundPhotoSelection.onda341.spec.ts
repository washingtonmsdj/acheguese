import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  createLatestPhotoPreviewGuard,
  judgeLostFoundPhoto,
} from "./lostFoundPhotoSelection";

const MAX = 5 * 1024 * 1024;

describe("judgeLostFoundPhoto (onda341)", () => {
  it("aceita os MIME da SSOT dentro do teto", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp", "image/gif"]) {
      expect(judgeLostFoundPhoto({ type, size: MAX }, MAX)).toEqual({ ok: true });
    }
  });

  it("rejeita tipo fora da SSOT na seleção, não só no upload", () => {
    for (const type of ["application/pdf", "image/svg+xml", "text/plain", ""]) {
      expect(judgeLostFoundPhoto({ type, size: 10 }, MAX)).toEqual({
        ok: false,
        reason: "type",
      });
    }
  });

  it("rejeita acima do teto e arquivo vazio", () => {
    expect(
      judgeLostFoundPhoto({ type: "image/png", size: MAX + 1 }, MAX),
    ).toEqual({ ok: false, reason: "size" });
    expect(judgeLostFoundPhoto({ type: "image/png", size: 0 }, MAX)).toEqual({
      ok: false,
      reason: "size",
    });
  });
});

describe("createLatestPhotoPreviewGuard (onda341)", () => {
  it("preview tardio da seleção anterior não sobrescreve a atual", () => {
    const guard = createLatestPhotoPreviewGuard();
    const first = guard.next();
    const second = guard.next();
    expect(guard.isCurrent(first)).toBe(false);
    expect(guard.isCurrent(second)).toBe(true);
  });
});

describe("fiação na página (onda341)", () => {
  const page = readFileSync(
    join(process.cwd(), "src/core/community-lost-found/pages/NovoAchadoPerdidoPage.tsx"),
    "utf8",
  );

  it("accept vem da SSOT e a seleção é julgada com guarda de preview", () => {
    expect(page).toContain("MEDIA_IMAGE_SOURCE_MIME_TYPES");
    expect(page).not.toContain('accept="image/jpeg,image/png,image/webp,image/gif"');
    expect(page).toContain("judgeLostFoundPhoto");
    expect(page).toContain("createLatestPhotoPreviewGuard");
    expect(page).toContain("isCurrent(token)");
  });
});
