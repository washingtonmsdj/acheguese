import { describe, expect, it } from "vitest";

import {
  graphemeLength,
  splitUserTextSegments,
  truncateByGrapheme,
} from "../userText";

describe("splitUserTextSegments", () => {
  it("linkifies only explicit https URLs, keeping surrounding text and breaks", () => {
    expect(
      splitUserTextSegments("Ajuda aqui:\nhttps://vaquinha.example.org/campanha obrigado!"),
    ).toEqual([
      { kind: "text", value: "Ajuda aqui:\n" },
      {
        kind: "link",
        value: "https://vaquinha.example.org/campanha",
        href: "https://vaquinha.example.org/campanha",
      },
      { kind: "text", value: " obrigado!" },
    ]);
  });

  it("never linkifies javascript:, data:, http: or bare domains", () => {
    for (const hostile of [
      "javascript:alert(1)",
      "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
      "http://example.org/pagina",
      "www.example.org/pagina",
      "example.org/pagina",
    ]) {
      expect(splitUserTextSegments(hostile)).toEqual([
        { kind: "text", value: hostile },
      ]);
    }
  });

  it("strips trailing sentence punctuation from the link", () => {
    const segments = splitUserTextSegments("Veja (https://example.org/ajuda).");
    expect(segments).toContainEqual({
      kind: "link",
      value: "https://example.org/ajuda",
      href: "https://example.org/ajuda",
    });
    expect(segments[segments.length - 1]).toEqual({ kind: "text", value: ")." });
  });
});

describe("truncateByGrapheme", () => {
  it("does not split emoji or composed characters at the boundary", () => {
    const text = "ola 👨‍👩‍👧‍👦 café fim";
    const cut = truncateByGrapheme(text, 6);
    expect(cut).toBe("ola 👨‍👩‍👧‍👦 ");
    expect(cut).not.toContain("�");
    expect(graphemeLength(cut)).toBe(6);
  });

  it("returns the text intact when it fits", () => {
    expect(truncateByGrapheme("curto", 50)).toBe("curto");
    expect(truncateByGrapheme("curto", 0)).toBe("");
  });
});
