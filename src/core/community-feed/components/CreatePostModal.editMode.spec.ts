import { describe, expect, it } from "vitest";
import {
  isValidEditedPostContent,
  resolveEditedPostContent,
} from "./CreatePostModal.editMode";
import { POST_LIMITS } from "@/shared/constants/socialContent";

describe("edição de post — só o conteúdo é editável (onda 321B)", () => {
  it("aceita conteúdo dentro do contrato do updatePostSchema", () => {
    expect(isValidEditedPostContent("a".repeat(POST_LIMITS.MIN_CONTENT_LENGTH))).toBe(true);
    expect(isValidEditedPostContent("a".repeat(POST_LIMITS.MAX_CONTENT_LENGTH))).toBe(true);
    // Post estruturado longo (>2000 do composer de criação) continua editável.
    expect(isValidEditedPostContent("a".repeat(2001))).toBe(true);
  });

  it("recusa curto demais, longo demais e só espaços", () => {
    expect(isValidEditedPostContent("a".repeat(POST_LIMITS.MIN_CONTENT_LENGTH - 1))).toBe(false);
    expect(isValidEditedPostContent("a".repeat(POST_LIMITS.MAX_CONTENT_LENGTH + 1))).toBe(false);
    expect(isValidEditedPostContent(" ".repeat(50))).toBe(false);
    expect(isValidEditedPostContent("")).toBe(false);
  });

  it("conta o conteúdo aparado, como o schema (.trim())", () => {
    const padded = `  ${"a".repeat(POST_LIMITS.MIN_CONTENT_LENGTH - 1)}  `;
    expect(isValidEditedPostContent(padded)).toBe(false);
    expect(resolveEditedPostContent("  texto do post  ")).toBe("texto do post");
  });
});
