import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

describe("public root home MVP contract", () => {

  it("uses public presentation labels without corrupting canonical geography", () => {
    const fallback = read("src/core/routing/utils/publicTerritoryFallbacks.ts");

    expect(fallback).toContain('name: "Complexo do Nordeste de Amaralina"');
    expect(fallback).toContain('[PUBLIC_LABEL_KEY]: "Complexo"');
    expect(fallback).toContain('[PUBLIC_ARTICLE_KEY]: "o"');
    expect(fallback).toContain('name: "Chapada do Rio Vermelho"');
    expect(fallback).toContain('publicLabel: "Chapada"');

  });

});
