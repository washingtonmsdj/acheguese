import { describe, expect, it } from "vitest";

import {
  getPublicPostPreview,
  normalizePublicPostPreviewContent,
  stripTechnicalSeedMarker,
} from "../publicPostContent";

describe("publicPostContent", () => {
  it("removes technical seed markers from public content", () => {
    expect(stripTechnicalSeedMarker("[MOCK_FEED_SEED_V1] Bom dia, bairro!")).toBe("Bom dia, bairro!");
    expect(getPublicPostPreview("[MOCK_FEED_SEED_V1] Bom dia, bairro!", 80)).toBe("Bom dia, bairro!");
  });

  it("keeps regular bracketed user content", () => {
    expect(stripTechnicalSeedMarker("[AVISO] Reuniao hoje")).toBe("[AVISO] Reuniao hoje");
  });

  it("uses fallback for empty content after sanitization", () => {
    expect(getPublicPostPreview("[MOCK_FEED_SEED_V1]", 80, "Publicacao local.")).toBe("Publicacao local.");
  });

  it("preserves line breaks and paragraphs in the post body", () => {
    const body = "PET PERDIDO\n\nSumiu na rua A.\n- coleira vermelha\n- porte medio";
    expect(stripTechnicalSeedMarker(body)).toBe(body);
    expect(stripTechnicalSeedMarker(`[SEED_X] ${body}`)).toBe(body);
  });

  it("collapses whitespace only in the preview form", () => {
    expect(normalizePublicPostPreviewContent("linha um\n\nlinha   dois")).toBe(
      "linha um linha dois",
    );
    expect(getPublicPostPreview("linha um\n\nlinha dois", 80)).toBe(
      "linha um linha dois",
    );
  });

  it("truncates the preview by grapheme, never splitting emoji", () => {
    const preview = getPublicPostPreview("a".repeat(10) + "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}" + "b".repeat(10), 12);
    expect(preview).not.toContain("\uFFFD");
    expect(preview.endsWith("...")).toBe(true);
    expect(preview).toContain("\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}");
  });
});
