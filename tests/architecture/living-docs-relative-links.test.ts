import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Docs vivos não podem linkar para arquivo que não existe.
 *
 * O índice canônico (`docs/README.md`) declara a árvore viva: tudo em
 * `docs/` fora do histórico (`10-archive/`), dos checkpoints encerrados
 * (`08-roadmap/checkpoints/`) e do catálogo de conceitos (pranchas, não
 * contrato), mais os documentos de entrada da raiz. Link relativo quebrado
 * nesses docs manda o leitor para um 404 do GitHub e já aconteceu: os
 * links de `DATA_MODELING.md`/`GEOGRAPHIC_FOUNDATION.md` apontavam para
 * `./ARCHITECTURE.md` dentro de `02-domain/` (o arquivo vive em
 * `03-architecture/`). Este guard deriva o conjunto vivo do filesystem —
 * documento novo na árvore viva nasce coberto, sem lista manual para
 * apodrecer — e reprova nomeando doc, link e destino resolvido.
 *
 * Âncora `#fragmento` também é conferida contra os headings do destino
 * (slug do GitHub), porque link para seção renomeada quebra em silêncio.
 * Link externo (http/mailto) e rota do app em code span não são arquivo e
 * ficam fora; rota escrita como link markdown reprova, de propósito.
 */

const ROOT = process.cwd();

const EXCLUDED_SEGMENTS = new Set(["10-archive", "catalogo-conceitos", "checkpoints"]);

function livingDocs(): string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!EXCLUDED_SEGMENTS.has(entry.name)) walk(join(dir, entry.name));
      } else if (entry.name.endsWith(".md")) {
        found.push(relative(ROOT, join(dir, entry.name)).split(sep).join("/"));
      }
    }
  };
  walk(resolve(ROOT, "docs"));
  return [...found, "README.md", "SECURITY.md"].sort();
}

/** Slug de heading do GitHub: minúsculas, sem pontuação, espaço vira hífen. */
function headingSlug(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    // Cada espaço vira um hífen ("Shared / Infrastructure" ->
    // "shared--infrastructure"): colapsar \s+ quebraria âncora válida.
    .replace(/ /g, "-");
}

function anchorsOf(content: string): Set<string> {
  const anchors = new Set<string>();
  for (const match of content.matchAll(/^#{1,6}\s+(.+)$/gm)) {
    anchors.add(headingSlug(match[1]));
  }
  return anchors;
}

interface BrokenLink {
  doc: string;
  link: string;
  resolved: string;
}

/**
 * Núcleo puro do guard (exists/read injetáveis para a prova negativa):
 * devolve todo link relativo cujo arquivo — ou âncora — não existe.
 */
function findBrokenLinks(
  doc: string,
  content: string,
  exists: (repoPath: string) => boolean,
  read: (repoPath: string) => string,
): BrokenLink[] {
  const broken: BrokenLink[] = [];
  // Bloco de código é exemplo, não link navegável.
  const prose = content.replace(/```[\s\S]*?```/g, "");
  for (const match of prose.matchAll(/\]\((<[^>]+>|[^\s)]+)(?:\s+"[^"]*")?\)/g)) {
    const link = match[1].replace(/^<|>$/g, "");
    if (/^[a-z][a-z0-9+.-]*:/i.test(link) || link.startsWith("//")) continue;
    const [rawPath, fragment] = link.split("#", 2);
    const path = decodeURIComponent(rawPath.split("?")[0]);
    const resolved = path
      ? relative(
          ROOT,
          path.startsWith("/")
            ? resolve(ROOT, `.${path}`)
            : resolve(ROOT, dirname(doc), path),
        )
          .split(sep)
          .join("/")
      : doc;
    if (!exists(resolved)) {
      broken.push({ doc, link, resolved });
      continue;
    }
    if (fragment && resolved.endsWith(".md")) {
      if (!anchorsOf(read(resolved)).has(decodeURIComponent(fragment))) {
        broken.push({ doc, link, resolved: `${resolved}#${fragment}` });
      }
    }
  }
  return broken;
}

describe("links relativos dos docs vivos resolvem para arquivo real", () => {
  it("prova negativa: link para arquivo inexistente e âncora renomeada reprovam nomeados", () => {
    const files = new Map([
      ["docs/02-domain/EXEMPLO.md", "# Exemplo\n"],
      ["docs/03-architecture/ARCHITECTURE.md", "# Arquitetura\n\n## Regras vigentes\n"],
    ]);
    const exists = (path: string) => files.has(path);
    const read = (path: string) => files.get(path) ?? "";

    const broken = findBrokenLinks(
      "docs/02-domain/EXEMPLO.md",
      [
        "[quebrado](./ARCHITECTURE.md)",
        "[ok](../03-architecture/ARCHITECTURE.md#regras-vigentes)",
        "[âncora morta](../03-architecture/ARCHITECTURE.md#secao-renomeada)",
        "[externo](https://example.com/nao-existe)",
        "```md\n[exemplo](./NAO-EXISTE.md)\n```",
      ].join("\n"),
      exists,
      read,
    );

    expect(broken).toEqual([
      {
        doc: "docs/02-domain/EXEMPLO.md",
        link: "./ARCHITECTURE.md",
        resolved: "docs/02-domain/ARCHITECTURE.md",
      },
      {
        doc: "docs/02-domain/EXEMPLO.md",
        link: "../03-architecture/ARCHITECTURE.md#secao-renomeada",
        resolved: "docs/03-architecture/ARCHITECTURE.md#secao-renomeada",
      },
    ]);
  });

  it("nenhum doc vivo linka para arquivo ou âncora inexistente", () => {
    const docs = livingDocs();
    // Parser não aprova vazio: a árvore viva tem dezenas de docs.
    expect(docs.length).toBeGreaterThan(50);
    expect(docs).toContain("docs/README.md");

    const broken = docs.flatMap((doc) =>
      findBrokenLinks(
        doc,
        readFileSync(resolve(ROOT, doc), "utf8"),
        (path) => existsSync(resolve(ROOT, path)),
        (path) => readFileSync(resolve(ROOT, path), "utf8"),
      ),
    );

    expect(
      broken,
      broken.map((b) => `${b.doc} -> ${b.link} (resolve para ${b.resolved})`).join("\n"),
    ).toEqual([]);
  });
});
