import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Interface vazia (corpo só com comentários), mesmo estendendo outros
 * tipos, é composição de props disfarçada: o equivalente honesto é
 * type alias com interseção (`type X = A & B`).
 *
 * A regra `@typescript-eslint/no-empty-object-type` do preset
 * recomendado reprova interface vazia sem extends ou com um único
 * extends, mas isenta a que estende 2+ tipos — foi assim que
 * `SheetContentProps` (sheet.tsx) e `BadgeProps` (badge.tsx)
 * sobreviveram ao lint do Phase Core. Este guard é deliberadamente
 * mais estrito que a regra: zero interfaces vazias em src/ e api/,
 * para o padrão não voltar silenciosamente.
 *
 * Se um dia houver caso legítimo de declaration merging, a exceção
 * entra aqui, nomeada e justificada, no mesmo PR.
 */

const SCAN_ROOTS = ["src", "api"] as const;

function emptyInterfaces(text: string): string[] {
  const names: string[] = [];
  const declaration = /\binterface\s+([A-Za-z_$][\w$]*)/g;

  for (const match of text.matchAll(declaration)) {
    const open = text.indexOf("{", match.index + match[0].length);
    if (open === -1) continue;

    // `interface` citado em texto/comentário sem declaração de verdade:
    // o cabeçalho até a chave não pode ter `;` nem `=`.
    const header = text.slice(match.index + match[0].length, open);
    if (header.includes(";") || header.includes("=")) continue;

    let depth = 0;
    let close = open;
    for (; close < text.length; close += 1) {
      if (text[close] === "{") depth += 1;
      if (text[close] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }

    const body = text
      .slice(open + 1, close)
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "")
      .trim();
    if (body === "") names.push(match[1]);
  }

  return names;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    if (!/\.(?:ts|tsx)$/.test(entry.name)) return [];
    if (entry.name.endsWith(".generated.ts")) return [];
    return [path];
  });
}

describe("no empty interface boundary", () => {
  it("keeps src/ and api/ free of empty interfaces", () => {
    const offenders = SCAN_ROOTS.flatMap((root) => sourceFiles(root))
      .flatMap((file) =>
        emptyInterfaces(readFileSync(file, "utf8")).map(
          (name) => `${file}: interface ${name}`,
        ),
      )
      .sort();

    expect(offenders).toEqual([]);
  });

  it("detects the empty-interface shapes it guards against", () => {
    expect(emptyInterfaces("interface Foo {}")).toEqual(["Foo"]);
    expect(emptyInterfaces("interface Foo extends Bar {}")).toEqual(["Foo"]);
    expect(
      emptyInterfaces("interface Foo\n  extends Bar,\n    Baz {\n  // nota\n}"),
    ).toEqual(["Foo"]);
    expect(emptyInterfaces("interface Foo { /* TODO */ }")).toEqual(["Foo"]);
    expect(
      emptyInterfaces(
        "interface Foo {\n  /** doc */\n  extra: string;\n}",
      ),
    ).toEqual([]);
  });
});
