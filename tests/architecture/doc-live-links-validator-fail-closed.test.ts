import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  extractRelativeLinks,
  validateFile,
} from "../../tools/architecture/validate-doc-live-links";

// Onda 295B: o validador so enxergava link inline `[texto](destino)`.
// Link por referencia, link HTML e destino vazio passavam verdes mesmo
// apontando para arquivo inexistente; referencia usada sem definicao
// renderiza texto literal e tambem passava.
describe("validate-doc-live-links fail-closed (onda 295B)", () => {
  function fixture(content: string, extraFiles: string[] = []) {
    const root = mkdtempSync(join(tmpdir(), "acheguese-doc-links-295b-"));
    const docs = join(root, "docs");
    mkdirSync(docs);
    writeFileSync(join(docs, "owner.md"), "# Owner");
    for (const file of extraFiles) {
      writeFileSync(join(docs, file), "# Extra");
    }
    const index = join(docs, "index.md");
    writeFileSync(index, content);
    return { root, index };
  }

  it("captura definicao de referencia e href/src HTML locais", () => {
    expect(
      extractRelativeLinks(
        [
          "[inline](./owner.md)",
          "[por referencia][dono]",
          "[dono]: ./owner.md \"titulo\"",
          "[quebrada]: <./ausente.md>",
          "[externa]: https://example.com/docs",
          "[^1]: nota de rodape, nao e link",
          '<a href="./pagina.md">pagina</a>',
          "<img src='./imagem.png' alt='x'>",
          "<a href=https://example.com>externo</a>",
          '<a href="#ancora">ancora</a>',
          '<a href="/empresas">rota web</a>',
        ].join("\n"),
      ),
    ).toEqual([
      "./owner.md",
      "./owner.md",
      "./ausente.md",
      "./pagina.md",
      "./imagem.png",
      // Ancora do proprio documento tambem e capturada/validada.
      "#ancora",
    ]);
  });

  it("reprova referencia e HTML quebrados, destino vazio e referencia indefinida", () => {
    const { root, index } = fixture(
      [
        "[ok][dono]",
        "[dono]: ./owner.md",
        "[quebrado][sumido-def]",
        "[sumido-def]: ./nao-existe.md",
        '<a href="./sem-pagina.md">x</a>',
        "[vazio]()",
        "[sem definicao][fantasma]",
        "[colapsado][]",
      ].join("\n"),
    );
    try {
      expect(validateFile(index)).toEqual([
        `${index} -> ./nao-existe.md`,
        `${index} -> ./sem-pagina.md`,
        `${index} -> (destino vazio)`,
        `${index} -> [fantasma] (referência indefinida)`,
        `${index} -> [colapsado] (referência indefinida)`,
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("ignora exemplos em cerca de codigo e code span, mas reprova cerca nao fechada", () => {
    const ok = fixture(
      [
        "[real](./owner.md)",
        "",
        "```md",
        "[exemplo](./nao-existe.md)",
        "[ref]: ./tambem-nao.md",
        '<a href="./nem-esse.md">x</a>',
        "```",
        "",
        "Use `[exemplo](./inline-nao.md)` na sintaxe.",
      ].join("\n"),
    );
    try {
      expect(validateFile(ok.index)).toEqual([]);
    } finally {
      rmSync(ok.root, { recursive: true, force: true });
    }

    const unclosed = fixture(
      ["[real](./owner.md)", "", "```md", "[escondido](./nao-existe.md)"].join(
        "\n",
      ),
    );
    try {
      expect(validateFile(unclosed.index)).toEqual([
        `${unclosed.index} -> (cerca de codigo nao fechada)`,
      ]);
    } finally {
      rmSync(unclosed.root, { recursive: true, force: true });
    }
  });

  it("resolve destino com parenteses balanceados sem truncar", () => {
    const { root, index } = fixture(
      ["[ok](./guia_(v2).md)", "[quebrado](./guia_(v3).md)"].join("\n"),
      ["guia_(v2).md"],
    );
    try {
      expect(validateFile(index)).toEqual([
        `${index} -> ./guia_(v3).md`,
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("reprova definicao de referencia sem destino", () => {
    const { root, index } = fixture(
      ["[uso][dono]", "", "[dono]:"].join("\n"),
    );
    try {
      expect(validateFile(index)).toContain(
        `${index} -> (destino vazio)`,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
