import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const walkTsx = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return walkTsx(full);
    return entry.name.endsWith(".tsx") && !full.includes("__tests__") ? [full] : [];
  });

/**
 * AvatarImage: pista visual de identidade sempre ao lado do nome em texto
 * ou dentro de controle com aria-label. O primitivo nasce decorativo
 * (alt="") para nenhum <img> renderizar sem alt; alt nomeado duplicaria o
 * nome adjacente. Avatar informativo isolado exige auditoria e atualização
 * deste guard no mesmo PR.
 */
describe("avatar — alt acessível", () => {
  it("primitivo nasce decorativo e fallback de iniciais é oculto", () => {
    const source = read("src/shared/components/ui/avatar.tsx");
    expect(source).toContain('alt = ""');
    expect(source).toContain("alt={alt}");
    expect(source).toContain('"aria-hidden": ariaHidden = true');
    expect(source).toContain("aria-hidden={ariaHidden}");
  });

  it("nenhum AvatarImage usa alt nomeado duplicando o nome adjacente", () => {
    const offenders: string[] = [];
    for (const file of walkTsx(resolve(process.cwd(), "src"))) {
      const source = readFileSync(file, "utf8");
      for (const tag of source.match(/<AvatarImage[\s\S]*?\/>/g) ?? []) {
        const alt = tag.match(/\balt\s*=\s*("[^"]*"|\{[^}]*\})/)?.[1];
        if (alt && alt !== '""' && alt !== '{""}') {
          offenders.push(`${file.slice(file.indexOf("src/"))}: ${tag.slice(0, 80)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
