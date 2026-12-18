import { describe, expect, it } from "vitest";
import {
  CreateCommentSchema,
  UpdateCommentSchema,
} from "../comment.schema";

const postId = "11111111-1111-4111-8111-111111111111";

describe("comment schema — trim antes de medir (onda 302B)", () => {
  it("rejeita comentário só de espaços na criação e na edição", () => {
    expect(
      CreateCommentSchema.safeParse({ post_id: postId, content: "   \n\t " })
        .success,
    ).toBe(false);
    expect(UpdateCommentSchema.safeParse({ content: "     " }).success).toBe(
      false,
    );
  });

  it("apara as pontas: o payload é o que o servidor persiste", () => {
    expect(
      CreateCommentSchema.parse({ post_id: postId, content: "  Olá, bairro  " })
        .content,
    ).toBe("Olá, bairro");
    expect(
      UpdateCommentSchema.parse({ content: "\n  Texto editado  " }).content,
    ).toBe("Texto editado");
  });

  it("teto medido após aparar, sem mascarar conteúdo longo real", () => {
    const padded = `  ${"a".repeat(2000)}  `;
    expect(
      CreateCommentSchema.safeParse({ post_id: postId, content: padded })
        .success,
    ).toBe(true);
    expect(
      UpdateCommentSchema.safeParse({ content: "a".repeat(2001) }).success,
    ).toBe(false);
  });
});
