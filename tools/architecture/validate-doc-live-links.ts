import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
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

interface ScannedMarkdown {
  /** Markdown sem cercas de codigo, code spans e comentarios HTML. */
  text: string;
  unclosedFence: boolean;
}

/**
 * Remove o que nao renderiza como link: cerca de codigo (``` ou ~~~),
 * code span inline e comentario HTML. Exemplo de sintaxe em doc nao e
 * link quebrado. Cerca nao fechada esconderia o resto do documento do
 * validador, entao ela e reportada em vez de engolida.
 */
function scanMarkdown(markdown: string): ScannedMarkdown {
  const lines = markdown.split("\n");
  const kept: string[] = [];
  let fence: { marker: string; length: number } | null = null;

  for (const line of lines) {
    const fenceMatch = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (fence) {
      if (
        fenceMatch &&
        fenceMatch[1][0] === fence.marker &&
        fenceMatch[1].length >= fence.length
      ) {
        fence = null;
      }
      kept.push("");
      continue;
    }
    if (fenceMatch) {
      fence = { marker: fenceMatch[1][0], length: fenceMatch[1].length };
      kept.push("");
      continue;
    }
    kept.push(line);
  }

  const text = kept
    .join("\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/(`+)(?:(?!\1)[\s\S])*?\1/g, "");

  return { text, unclosedFence: fence !== null };
}

function isLocalLink(link: string): boolean {
  return (
    !link.startsWith("#") &&
    !link.startsWith("/") &&
    !/^[a-z][a-z0-9+.-]*:/i.test(link)
  );
}

interface ReferenceDefinition {
  label: string;
  /** Destino bruto; "" quando a definicao nao declara destino. */
  target: string;
  index: number;
}

function normalizeLabel(label: string): string {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

// Definicao de referencia: `[rotulo]: destino "titulo"` no inicio da
// linha (destino pode vir na linha seguinte, entre <> ou nao). Nota de
// rodape `[^1]:` nao e link e fica fora.
const REFERENCE_DEFINITION =
  /^ {0,3}\[([^\]^][^\]]*)\]:[ \t]*(?:\n[ \t]*)?(?:<([^<>\n]*)>|(\S+))?(?:[ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?[ \t]*$/gm;

function referenceDefinitions(text: string): ReferenceDefinition[] {
  return [...text.matchAll(REFERENCE_DEFINITION)].map((match) => ({
    label: normalizeLabel(match[1]),
    target: match[2] ?? match[3] ?? "",
    index: match.index,
  }));
}

interface FoundLink {
  target: string;
  index: number;
}

/**
 * Captura todos os destinos locais que renderizam como link: inline
 * `[texto](destino)` (inclusive ../, nome sem prefixo ./ e parenteses
 * balanceados no nome), definicao de referencia `[rotulo]: destino` e
 * HTML `<a href>`/`<img src>` embutido no Markdown. Links externos,
 * rotas absolutas do site e ancora no mesmo documento nao correspondem
 * a arquivos versionados. Destino vazio volta como "" para reprovar:
 * `[texto]()` renderiza link sem destino, nao e link valido.
 */
export function extractRelativeLinks(markdown: string): string[] {
  return extractLinks(scanMarkdown(markdown).text).map((link) => link.target);
}

function extractLinks(text: string): FoundLink[] {
  const found: FoundLink[] = [];
  const push = (target: string | undefined, index: number) => {
    const value = target ?? "";
    if (value === "" || isLocalLink(value)) {
      found.push({ target: value, index });
    }
  };

  for (const match of text.matchAll(
    /!?\[[^\]]*\]\(\s*(?:<([^<>\n]*)>|((?:\\.|[^\s()\\]|\((?:\\.|[^\s()\\])*\))+))?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g,
  )) {
    push(match[1] ?? match[2], match.index);
  }

  for (const definition of referenceDefinitions(text)) {
    push(definition.target, definition.index);
  }

  for (const match of text.matchAll(
    /<(?:a|img|link|source)\b[^>]*?\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
  )) {
    push(match[1] ?? match[2] ?? match[3], match.index);
  }

  return found.sort((a, b) => a.index - b.index);
}

/**
 * Uso de referencia completa/colapsada (`[texto][rotulo]`, `[rotulo][]`,
 * imagem idem) sem definicao correspondente renderiza texto literal:
 * e link quebrado silencioso, entao reprova. Atalho `[rotulo]` sozinho
 * fica fora: colchete em prosa nao e necessariamente link.
 */
function undefinedReferences(text: string): string[] {
  const defined = new Set(
    referenceDefinitions(text).map((definition) => definition.label),
  );
  const undefinedLabels: string[] = [];

  for (const match of text.matchAll(/!?\[([^\]]+)\]\[([^\]]*)\]/g)) {
    const label = normalizeLabel(match[2] || match[1]);
    if (!label.startsWith("^") && !defined.has(label)) {
      undefinedLabels.push(label);
    }
  }

  return undefinedLabels;
}

export function validateFile(filePath: string): string[] {
  const { text, unclosedFence } = scanMarkdown(
    readFileSync(filePath, "utf8"),
  );
  const missing: string[] = [];

  for (const { target: link } of extractLinks(text)) {
    if (!link) {
      missing.push(`${filePath} -> (destino vazio)`);
      continue;
    }
    const pathname = link.split(/[?#]/, 1)[0];
    let decoded: string;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      missing.push(`${filePath} -> ${link} (URL malformada)`);
      continue;
    }

    if (!decoded || !existsSync(resolve(dirname(filePath), decoded))) {
      missing.push(`${filePath} -> ${link}`);
    }
  }

  for (const label of undefinedReferences(text)) {
    missing.push(`${filePath} -> [${label}] (referencia nao definida)`);
  }

  if (unclosedFence) {
    missing.push(`${filePath} -> (cerca de codigo nao fechada)`);
  }

  return missing;
}

function main(): void {
  const missingLinks: string[] = [];

  for (const file of LIVE_DOCS) {
    if (!existsSync(file)) {
      missingLinks.push(`arquivo ausente: ${file}`);
      continue;
    }
    missingLinks.push(...validateFile(file));
  }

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
