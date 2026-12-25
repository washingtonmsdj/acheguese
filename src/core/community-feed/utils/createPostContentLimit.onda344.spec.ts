import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { POST_LIMITS } from "@/shared/constants/socialContent";

import {
  buildPrefixedPostContent,
  isPostContentWithinLimit,
  resolveDescriptionMaxLength,
} from "./createPostContentLimit";

const modal = readFileSync(
  "src/core/community-feed/components/CreatePostModal.tsx",
  "utf8",
);

describe("CreatePostModal: teto de conteúdo é o SSOT POST_LIMITS (onda 344B)", () => {
  it("conteúdo genérico usa MAX_CONTENT_LENGTH, sem 2000 hardcoded", () => {
    expect(modal).not.toContain("maxLength={2000}");
    expect(modal).not.toContain("/2000");
    expect(modal).not.toContain("<= 2000");
    expect(modal).toContain("maxLength={POST_LIMITS.MAX_CONTENT_LENGTH}");
  });

  it("descrições estruturadas têm teto derivado do prefixo do conteúdo", () => {
    expect(modal).toContain("resolveDescriptionMaxLength(problemContentPrefix)");
    expect(modal).toContain("resolveDescriptionMaxLength(eventContentPrefix)");
    expect(modal).toContain(
      "resolveDescriptionMaxLength(opportunityContentPrefix)",
    );
    expect(modal).toContain("isPostContentWithinLimit(");
  });

  it("limite da descrição desconta o prefixo que vai no conteúdo", () => {
    const prefix = "Problema: buraco\n\n";
    expect(resolveDescriptionMaxLength(prefix)).toBe(
      POST_LIMITS.MAX_CONTENT_LENGTH - prefix.length,
    );
    expect(resolveDescriptionMaxLength("")).toBe(
      POST_LIMITS.MAX_CONTENT_LENGTH,
    );
    expect(
      resolveDescriptionMaxLength("x".repeat(POST_LIMITS.MAX_CONTENT_LENGTH + 1)),
    ).toBe(0);
  });

  it("conteúdo montado no teto passa; um caractere acima não passa", () => {
    const prefix = "Evento: ";
    const atLimit = buildPrefixedPostContent(
      prefix,
      `  ${"a".repeat(resolveDescriptionMaxLength(prefix))}  `,
    );
    expect(atLimit).toHaveLength(POST_LIMITS.MAX_CONTENT_LENGTH);
    expect(isPostContentWithinLimit(atLimit)).toBe(true);
    expect(isPostContentWithinLimit(`${atLimit}a`)).toBe(false);
    // Post válido de 3000 chars (criado/editar) não é barrado pelo teto antigo.
    expect(isPostContentWithinLimit("a".repeat(3000))).toBe(true);
  });
});
