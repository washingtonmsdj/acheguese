import { readFileSync, statSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// docs/README.md permanece a única porta de entrada documental.
// Validar também os índices ativos e o owner de manutenção evita a volta
// silenciosa de links para caminhos renomeados/arquivados.
export const LIVE_DOCS = [
  "README.md",
  "docs/README.md",
  "docs/03-architecture/ARCHITECTURE.md",
  "docs/03-architecture/MAINTENANCE.md",
  "docs/07-modules/SEARCH_SSOT.md",
  "docs/07-modules/MEDIA_ASSET_SSOT.md",
  "docs/08-roadmap/README.md",
  "docs/08-roadmap/NEXT-STEPS.md",
  "src/modules/README.md",
  "src/modules/business/README.md",
  "src/modules/business/VALIDATION.md",
  "src/core/location/README.md",
  "src/core/billing/README.md",
] as const;

// A raiz é derivada deste arquivo, nunca do cwd: rodar o validador de um
// subdiretório validava a árvore errada (verde falso) ou acusava ausências
// inexistentes.
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const UNDEFINED_REFERENCE_PREFIX = "ref-indefinida:";
const DANGEROUS_SCHEME = /^(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/i;

/** Remove cercas de código, código inline e comentários HTML (exemplos não são links). */
function stripCode(markdown: string): string {
  const lines = markdown.split("\n");
  let fence: { marker: string; length: number } | null = null;
  const kept = lines.map((line) => {
    const fenceMatch = line.match(/^[ ]{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!fence) {
        fence = { marker, length: fenceMatch[1].length };
        return "";
      }
      if (marker === fence.marker && fenceMatch[1].length >= fence.length) {
        fence = null;
        return "";
      }
    }
    return fence ? "" : line;
  });

  // Código inline só na mesma linha: um backtick solto no texto não pode
  // esconder links das linhas seguintes (fail-open).
  return kept
    .join("\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/(`+)([^\n]*?)\1(?!`)/g, "");
}

function hasUnclosedFence(markdown: string): boolean {
  let fence: { marker: string; length: number } | null = null;
  for (const line of markdown.split("\n")) {
    const fenceMatch = line.match(/^[ ]{0,3}(`{3,}|~{3,})/);
    if (!fenceMatch) continue;
    const marker = fenceMatch[1][0];
    if (!fence) fence = { marker, length: fenceMatch[1].length };
    else if (marker === fence.marker && fenceMatch[1].length >= fence.length)
      fence = null;
  }
  return fence !== null;
}

function normalizeLabel(label: string): string {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

interface ReferenceDefinitions {
  destinations: Array<{ destination: string; index: number }>;
  labels: Set<string>;
  textWithoutDefinitions: string;
}

/**
 * Definições de referência (`[rotulo]: destino`) são validadas mesmo sem uso:
 * definição morta apontando para arquivo renomeado é legado documental.
 * Notas de rodapé (`[^1]: texto`) não são links e ficam fora.
 */
function collectReferenceDefinitions(text: string): ReferenceDefinitions {
  const destinations: Array<{ destination: string; index: number }> = [];
  const labels = new Set<string>();
  const definitionPattern =
    /^[ ]{0,3}\[([^\]\n]+)\]:[ \t]*(?:\n[ \t]*)?(?:<([^<>\n]*)>|(\S+))?(?:(?:[ \t]+|[ \t]*\n[ \t]*)(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?[ \t]*$/gm;

  const textWithoutDefinitions = text.replace(
    definitionPattern,
    (
      whole,
      label: string,
      angled: string | undefined,
      bare: string | undefined,
      offset: number,
    ) => {
      if (label.startsWith("^")) return whole;
      labels.add(normalizeLabel(label));
      destinations.push({ destination: angled ?? bare ?? "", index: offset });
      // Remocao preservando comprimento: indices do corpo continuam
      // comparaveis aos das definicoes para ordenar pela ordem do documento.
      return whole.replace(/[^\n]/g, " ");
    },
  );

  return { destinations, labels, textWithoutDefinitions };
}

/** Lê o texto entre colchetes balanceados a partir de `start` (índice do `[`). */
function readBracketed(
  text: string,
  start: number,
): { content: string; end: number } | null {
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (char === "\\") {
      i += 1;
      continue;
    }
    if (char === "[") depth += 1;
    if (char === "]") {
      depth -= 1;
      if (depth === 0) return { content: text.slice(start + 1, i), end: i };
    }
  }
  return null;
}

/** Lê `(destino "titulo")` a partir do `(`; destino pode ter parênteses balanceados. */
function readInlineDestination(
  text: string,
  start: number,
): { destination: string; end: number } | null {
  let i = start + 1;
  while (i < text.length && /\s/.test(text[i])) i += 1;

  let destination = "";
  if (text[i] === "<") {
    const close = text.indexOf(">", i + 1);
    if (close === -1 || text.slice(i + 1, close).includes("\n")) return null;
    destination = text.slice(i + 1, close);
    i = close + 1;
  } else {
    let depth = 0;
    while (i < text.length) {
      const char = text[i];
      if (char === "\\" && i + 1 < text.length) {
        destination += text[i + 1];
        i += 2;
        continue;
      }
      if (char === "(") depth += 1;
      if (char === ")") {
        if (depth === 0) break;
        depth -= 1;
      }
      if (/\s/.test(char) && depth === 0) break;
      destination += char;
      i += 1;
    }
    if (depth !== 0) return null;
  }

  while (i < text.length && /\s/.test(text[i])) i += 1;
  // Título opcional em "...", '...' ou (...).
  const title = text.slice(i).match(/^(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\))/);
  if (title) {
    i += title[0].length;
    while (i < text.length && /\s/.test(text[i])) i += 1;
  }
  if (text[i] !== ")") return null;
  return { destination, end: i };
}

function extractHtmlDestinations(
  text: string,
): Array<{ destination: string; index: number }> {
  const destinations: Array<{ destination: string; index: number }> = [];
  for (const tag of text.matchAll(/<(a|img|link|source)\b[^>]*>/gi)) {
    const tagName = tag[1].toLowerCase();
    const attribute = tagName === "a" || tagName === "link" ? "href" : "src";
    const attrMatch = tag[0].match(
      new RegExp(`(?<![-\\w])${attribute}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"),
    );
    if (attrMatch) {
      destinations.push({
        destination: attrMatch[1] ?? attrMatch[2] ?? attrMatch[3] ?? "",
        index: tag.index,
      });
    } else if (new RegExp(`(?<![-\\w])${attribute}(?![-\\w])`, "i").test(tag[0])) {
      destinations.push({ destination: "", index: tag.index });
    }
  }
  return destinations;
}

function isExternalOrSiteRoute(link: string): boolean {
  if (link.startsWith(UNDEFINED_REFERENCE_PREFIX)) return false;
  if (DANGEROUS_SCHEME.test(link)) return false;
  return link.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(link);
}

/**
 * Captura todos os destinos locais de um Markdown vivo: inline (inclusive
 * texto com colchetes aninhados), definições de referência, HTML
 * (`<a href>`, `<img src>`) e âncoras do próprio documento. Destino vazio
 * entra como "" e referência usada sem definição como
 * `ref-indefinida:<rotulo>`, para `validateFile` reprovar fail-closed.
 * Links externos e rotas absolutas do site não são arquivos versionados.
 * Exemplos dentro de código não são links.
 */
export function extractRelativeLinks(markdown: string): string[] {
  const text = stripCode(markdown);
  const references = collectReferenceDefinitions(text);
  const body = references.textWithoutDefinitions;
  const destinations: Array<{ destination: string; index: number }> = [
    ...references.destinations,
  ];

  for (let i = 0; i < body.length; i += 1) {
    if (body[i] !== "[") continue;
    // `\[` é colchete literal; `\\[` é barra literal seguida de link.
    let backslashes = 0;
    while (body[i - 1 - backslashes] === "\\") backslashes += 1;
    if (backslashes % 2 === 1) continue;
    const bracketed = readBracketed(body, i);
    if (!bracketed) continue;
    const after = bracketed.end + 1;

    if (body[after] === "(") {
      const inline = readInlineDestination(body, after);
      if (inline) {
        destinations.push({ destination: inline.destination, index: i });
        i = inline.end;
      }
      continue;
    }

    if (body[after] === "[") {
      const labelBracket = readBracketed(body, after);
      if (labelBracket) {
        const label = labelBracket.content || bracketed.content;
        if (!references.labels.has(normalizeLabel(label))) {
          destinations.push({
            destination: `${UNDEFINED_REFERENCE_PREFIX}${label}`,
            index: i,
          });
        }
        i = labelBracket.end;
      }
      continue;
    }

    // Atalho `[rotulo]` só é link quando há definição correspondente;
    // checkbox/citação sem definição é texto literal.
    if (
      body[after] !== ":" &&
      references.labels.has(normalizeLabel(bracketed.content))
    ) {
      i = bracketed.end;
    }
  }

  destinations.push(...extractHtmlDestinations(body));

  return destinations
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.destination)
    .filter((link) => !isExternalOrSiteRoute(link));
}

function slugifyHeading(heading: string): string {
  const plain = heading
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[`*_~]/g, "")
    .trim()
    .toLowerCase();
  return plain.replace(/[^\p{L}\p{N} _-]/gu, "").replace(/ /g, "-");
}

/** Âncoras que o GitHub gera para um Markdown: títulos ATX/setext e ids HTML. */
export function extractAnchors(markdown: string): Set<string> {
  const text = stripCode(markdown);
  const anchors = new Set<string>();
  const seen = new Map<string, number>();
  const addHeading = (heading: string) => {
    const slug = slugifyHeading(heading);
    if (!slug) return;
    const count = seen.get(slug) ?? 0;
    seen.set(slug, count + 1);
    anchors.add(count === 0 ? slug : `${slug}-${count}`);
  };

  const lines = text.split("\n");
  lines.forEach((line, index) => {
    const atx = line.match(/^[ ]{0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/);
    if (atx) {
      addHeading(atx[1]);
      return;
    }
    const next = lines[index + 1] ?? "";
    if (
      line.trim() &&
      !/^[ ]{0,3}(?:[-*+]|\d+[.)])[ \t]/.test(line) &&
      /^[ ]{0,3}(?:=+|-+)[ \t]*$/.test(next)
    ) {
      addHeading(line);
    }
  });

  for (const match of text.matchAll(
    /(?<![-\w])(?:id|name)\s*=\s*(?:"([^"]+)"|'([^']+)')/gi,
  )) {
    anchors.add(match[1] ?? match[2]);
  }
  return anchors;
}

function isMarkdownFile(filePath: string): boolean {
  return [".md", ".mdx"].includes(extname(filePath).toLowerCase());
}

function isRegularFile(filePath: string): boolean {
  try {
    return statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function exists(filePath: string): boolean {
  try {
    statSync(filePath);
    return true;
  } catch {
    return false;
  }
}

export function validateFile(filePath: string): string[] {
  if (!isRegularFile(filePath)) {
    return [`${filePath} (não é arquivo regular legível)`];
  }
  const content = readFileSync(filePath, "utf8");
  const missing: string[] = [];
  if (hasUnclosedFence(content)) {
    missing.push(`${filePath} -> (cerca de codigo nao fechada)`);
  }
  const anchorCache = new Map<string, Set<string>>();

  const anchorsOf = (target: string): Set<string> => {
    let anchors = anchorCache.get(target);
    if (!anchors) {
      anchors = extractAnchors(readFileSync(target, "utf8"));
      anchorCache.set(target, anchors);
    }
    return anchors;
  };

  for (const link of extractRelativeLinks(content)) {
    if (link.startsWith(UNDEFINED_REFERENCE_PREFIX)) {
      missing.push(
        `${filePath} -> [${link.slice(UNDEFINED_REFERENCE_PREFIX.length)}] (referência indefinida)`,
      );
      continue;
    }
    if (DANGEROUS_SCHEME.test(link)) {
      missing.push(`${filePath} -> ${link} (esquema perigoso)`);
      continue;
    }
    if (!link) {
      missing.push(`${filePath} -> (destino vazio)`);
      continue;
    }

    const hashIndex = link.indexOf("#");
    const beforeHash = hashIndex === -1 ? link : link.slice(0, hashIndex);
    const rawFragment = hashIndex === -1 ? "" : link.slice(hashIndex + 1);
    const pathname = beforeHash.split("?", 1)[0];

    let decodedPath: string;
    let fragment: string;
    try {
      decodedPath = decodeURIComponent(pathname);
      fragment = decodeURIComponent(rawFragment);
    } catch {
      missing.push(`${filePath} -> ${link} (URL malformada)`);
      continue;
    }

    const target = decodedPath ? resolve(dirname(filePath), decodedPath) : filePath;

    if (!decodedPath && !fragment) {
      missing.push(`${filePath} -> ${link}`);
      continue;
    }
    if (!exists(target)) {
      missing.push(`${filePath} -> ${link}`);
      continue;
    }
    // Âncora morta em Markdown é link quebrado, mesmo com o arquivo presente.
    if (
      fragment &&
      isRegularFile(target) &&
      isMarkdownFile(target) &&
      !anchorsOf(target).has(fragment)
    ) {
      missing.push(`${filePath} -> ${link} (âncora inexistente)`);
    }
  }

  return missing;
}

export function collectLiveDocIssues(rootDir: string = REPO_ROOT): string[] {
  const issues: string[] = [];
  for (const file of LIVE_DOCS) {
    const absolute = resolve(rootDir, file);
    if (!isRegularFile(absolute)) {
      issues.push(`arquivo ausente: ${file}`);
      continue;
    }
    issues.push(
      ...validateFile(absolute).map((issue) =>
        issue.startsWith(`${absolute} ->`)
          ? `${file}${issue.slice(absolute.length)}`
          : issue,
      ),
    );
  }
  return issues;
}

function main(): void {
  const missingLinks = collectLiveDocIssues();

  if (missingLinks.length > 0) {
    console.error("Falha na validacao de links dos docs vivos.");
    for (const entry of missingLinks) {
      console.error(`- ${entry}`);
    }
    process.exit(1);
  }

  console.log("Links dos docs vivos validados com sucesso.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

/** Alias da onda 317B. */
export const documentAnchors = extractAnchors;
