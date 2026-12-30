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
  collectLiveDocIssues,
  extractRelativeLinks,
  LIVE_DOCS,
  validateFile,
} from "../../tools/architecture/validate-doc-live-links";

describe("links do SSOT documental", () => {
  it("inclui links parent, sibling e sem prefixo; ignora links externos e rotas web", () => {
    expect(
      extractRelativeLinks(`
[parent](../README.md)
[sibling](./owner.md#seccao)
[bare](owner.md "titulo")
[encoded](./space%20name.md)
[external](https://example.com/docs)
[email](mailto:contato@example.com)
[anchor](#titulo)
[site](/empresas)
`),
    ).toEqual([
      "../README.md",
      "./owner.md#seccao",
      "owner.md",
      "./space%20name.md",
      "#titulo",
    ]);
  });

  it("captura referência, HTML, destino vazio, aninhado e esquema perigoso; ignora código e rodapé", () => {
    expect(
      extractRelativeLinks(
        [
          "[por referencia][dono]",
          "[sem definicao][fantasma]",
          "[vazio]()",
          "[aninhado [interno] texto](./nested.md)",
          "[perigoso](javascript:alert(1))",
          '<a href="./html.md">html</a>',
          "<img src='./img.png'>",
          "- [ ] tarefa pendente",
          "Texto com nota[^1].",
          "",
          "[dono]: ./owner.md",
          "[^1]: nota de rodape, nao e link",
          "",
          "```md",
          "[exemplo](./dentro-de-codigo.md)",
          "```",
          "`[inline](./codigo-inline.md)`",
          "<!-- [comentario](./comentario.md) -->",
        ].join("\n"),
      ),
    ).toEqual([
      // Ordem do documento: definicao de referencia entra onde aparece.
      "ref-indefinida:fantasma",
      "",
      "./nested.md",
      "javascript:alert(1)",
      "./html.md",
      "./img.png",
      "./owner.md",
    ]);
  });

  it("resolve links a partir do diretorio do documento, sem remover ../", () => {
    const root = mkdtempSync(join(tmpdir(), "acheguese-doc-links-"));
    try {
      const docs = join(root, "docs");
      mkdirSync(docs);
      writeFileSync(join(root, "README.md"), "# Raiz");
      writeFileSync(join(docs, "owner.md"), "# Owner\n\n## Contrato\n");
      writeFileSync(join(docs, "space name.md"), "# Com espaco");
      const index = join(docs, "index.md");

      writeFileSync(
        index,
        [
          "[raiz](../README.md)",
          "[dono](./owner.md#contrato)",
          "[codificado](./space%20name.md)",
          "[quebrado pai](../nao-existe.md)",
          "[quebrado local](./ausente.md)",
          "[url malformada](./nome%ZZ.md)",
        ].join("\n"),
      );

      expect(validateFile(index)).toEqual([
        `${index} -> ../nao-existe.md`,
        `${index} -> ./ausente.md`,
        `${index} -> ./nome%ZZ.md (URL malformada)`,
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("reprova referência/HTML mortos, destino vazio, referência indefinida e âncora morta", () => {
    const root = mkdtempSync(join(tmpdir(), "acheguese-doc-links-"));
    try {
      writeFileSync(
        join(root, "owner.md"),
        [
          "# Owner",
          "",
          "## Seção Viva",
          "",
          "## Repetido",
          "",
          "## Repetido",
          "",
          "Titulo Setext",
          "-------------",
          "",
          '<a id="ancora-html"></a>',
        ].join("\n"),
      );
      const index = join(root, "index.md");
      writeFileSync(
        index,
        [
          "# Índice",
          "",
          "[ancora viva](./owner.md#seção-viva)",
          "[duplicado](./owner.md#repetido-1)",
          "[setext](./owner.md#titulo-setext)",
          "[html id](./owner.md#ancora-html)",
          "[mesmo documento](#índice)",
          "[referencia viva][dono]",
          "[ancora morta](./owner.md#secao-inexistente)",
          "[ancora propria morta](#titulo-inexistente)",
          "[referencia morta][morto]",
          "[sem definicao][fantasma]",
          "[vazio]()",
          "[perigoso](javascript:alert(1))",
          '<a href="./html-morto.md">html</a>',
          '<img src="./img-morta.png">',
          "",
          "[dono]: ./owner.md",
          "[morto]: ./renomeado.md",
        ].join("\n"),
      );

      // Ordem do documento: definicao [morto] aparece no fim.
      expect(validateFile(index)).toEqual([
        `${index} -> ./owner.md#secao-inexistente (âncora inexistente)`,
        `${index} -> #titulo-inexistente (âncora inexistente)`,
        `${index} -> [fantasma] (referência indefinida)`,
        `${index} -> (destino vazio)`,
        `${index} -> javascript:alert(1) (esquema perigoso)`,
        `${index} -> ./html-morto.md`,
        `${index} -> ./img-morta.png`,
        `${index} -> ./renomeado.md`,
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("mantém resolvidos os links dos índices e contratos documentais ativos", () => {
    expect(LIVE_DOCS).toContain("docs/README.md");
    expect(LIVE_DOCS).toContain("docs/03-architecture/MAINTENANCE.md");
    expect(LIVE_DOCS).toContain("docs/08-roadmap/README.md");
    // Raiz derivada do validador, não do cwd do processo de teste.
    expect(collectLiveDocIssues()).toEqual([]);
  });

  it("acusa documento vivo ausente na raiz informada", () => {
    const root = mkdtempSync(join(tmpdir(), "acheguese-doc-links-"));
    try {
      expect(collectLiveDocIssues(root)).toContain(
        "arquivo ausente: docs/README.md",
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("links do SSOT documental (onda 317B)", () => {
  it("inclui links parent, sibling e sem prefixo; ignora links externos e rotas web", () => {
    expect(
      extractRelativeLinks(`
[parent](../README.md)
[sibling](./owner.md#seccao)
[bare](owner.md "titulo")
[encoded](./space%20name.md)
[external](https://example.com/docs)
[email](mailto:contato@example.com)
[anchor](#titulo)
[site](/empresas)
`),
    ).toEqual([
      "../README.md",
      "./owner.md#seccao",
      "owner.md",
      "./space%20name.md",
      // Ancora do proprio documento tambem e validada (fail-closed).
      "#titulo",
    ]);
  });

  it("resolve links a partir do diretorio do documento, sem remover ../", () => {
    const root = mkdtempSync(join(tmpdir(), "acheguese-doc-links-"));
    try {
      const docs = join(root, "docs");
      mkdirSync(docs);
      writeFileSync(join(root, "README.md"), "# Raiz");
      writeFileSync(join(docs, "owner.md"), "# Owner\n\n## Contrato\n");
      writeFileSync(join(docs, "space name.md"), "# Com espaco");
      const index = join(docs, "index.md");

      writeFileSync(
        index,
        [
          "[raiz](../README.md)",
          "[dono](./owner.md#contrato)",
          "[codificado](./space%20name.md)",
          "[quebrado pai](../nao-existe.md)",
          "[quebrado local](./ausente.md)",
          "[url malformada](./nome%ZZ.md)",
        ].join("\n"),
      );

      expect(validateFile(index)).toEqual([
        `${index} -> ../nao-existe.md`,
        `${index} -> ./ausente.md`,
        `${index} -> ./nome%ZZ.md (URL malformada)`,
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("não aprova referência, HTML, link vazio nem âncora que o regex inline não via", () => {
    const root = mkdtempSync(join(tmpdir(), "acheguese-doc-links-"));
    try {
      writeFileSync(join(root, "alvo.md"), "# Título Real\n\n## Seção Um\n");
      const index = join(root, "index.md");
      writeFileSync(
        index,
        [
          "# Índice",
          "[referência][guia]",
          "[atalho]",
          "[sem definição][fantasma]",
          '<a href="./ausente-html.md">html</a>',
          "<img src='./ausente-img.png'>",
          "[vazio]()",
          "[âncora quebrada](./alvo.md#seccao-inexistente)",
          "[âncora própria quebrada](#nao-existe)",
          "[âncora ok](./alvo.md#seção-um)",
          "[âncora própria ok](#índice)",
          "[linha](./alvo.md#L2)",
          "```md",
          "[exemplo](./nao-e-link.md)",
          "```",
          "`[inline](./tambem-nao.md)`",
          "<!-- [comentário](./nem-este.md) -->",
          "[guia]: ./ausente-ref.md",
          "[atalho]: ./ausente-atalho.md",
          "[^1]: nota de rodapé, não é link",
        ].join("\n"),
      );

      // Ordem do documento; definicoes de referencia entram na posicao
      // em que aparecem. #L2 nao e ancora de titulo: tambem reprova.
      expect(validateFile(index)).toEqual([
        `${index} -> [fantasma] (referência indefinida)`,
        `${index} -> ./ausente-html.md`,
        `${index} -> ./ausente-img.png`,
        `${index} -> (destino vazio)`,
        `${index} -> ./alvo.md#seccao-inexistente (âncora inexistente)`,
        `${index} -> #nao-existe (âncora inexistente)`,
        `${index} -> ./alvo.md#L2 (âncora inexistente)`,
        `${index} -> ./ausente-ref.md`,
        `${index} -> ./ausente-atalho.md`,
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("extrai referência e HTML na ordem do documento, sem código de exemplo", () => {
    expect(
      extractRelativeLinks(
        [
          '<a href="./html.md">h</a>',
          "[inline](./inline.md)",
          "```",
          "[exemplo](./exemplo.md)",
          "```",
          "[uso][rotulo]",
          "[rotulo]: ./referencia.md",
        ].join("\n"),
      ),
    ).toEqual(["./html.md", "./inline.md", "./referencia.md"]);
  });

  it("mantém resolvidos os links dos índices e contratos documentais ativos", () => {
    expect(LIVE_DOCS).toContain("docs/README.md");
    expect(LIVE_DOCS).toContain("docs/03-architecture/MAINTENANCE.md");
    expect(LIVE_DOCS).toContain("docs/08-roadmap/README.md");
    for (const file of LIVE_DOCS) {
      expect(validateFile(file), file).toEqual([]);
    }
  });
});
