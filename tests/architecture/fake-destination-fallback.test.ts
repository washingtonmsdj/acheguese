import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { getBusinessUrl } from "@/app/features/business-landing/utils/businessHelpers";
import { getHomeDiscoveryDocumentHref } from "@/core/landing/utils/landingPresentation";
import type { Business } from "@/app/features/business-landing/sections/types";
import type { SearchDocument } from "@/core/search";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry) && !/\.(spec|test)\./.test(entry)
      ? [path]
      : [];
  });
}

/**
 * Destino fingido: card/link de entidade sem URL provada caindo na lista
 * genérica, no hub do módulo ou em "#" — o clique promete a entidade e
 * entrega outra tela. Sem destino provado, o correto é card não-clicável,
 * marcador sem URL ou erro honesto.
 */
describe("fake destination fallback", () => {
  it("returns null instead of a generic destination for unproven entities", () => {
    const canonical = () => "/ba/salvador/empresas/padaria-x";
    const base = { id: "business-1" } as Business;

    expect(getBusinessUrl(base, canonical)).toBeNull();
    expect(
      getBusinessUrl({ ...base, slug: "padaria-x" }, canonical),
    ).toBeNull();
    expect(
      getBusinessUrl(
        { ...base, slug: "padaria-x", geographic_path: "/br/ba/salvador" },
        canonical,
      ),
    ).toBe("/ba/salvador/empresas/padaria-x");

    const document = { id: "doc-1", type: "business", title: "Padaria" } as SearchDocument;
    expect(getHomeDiscoveryDocumentHref(document)).toBeNull();
    expect(
      getHomeDiscoveryDocumentHref({ ...document, url: "/empresas/padaria-x" }),
    ).toBe("/empresas/padaria-x");
  });

  it("keeps entity cards from falling back to generic destinations", () => {
    const offenders: string[] = [];
    const patterns: Array<[RegExp, string]> = [
      [/(?:to|href)=\{[^}]*(\?\?|\|\|)\s*["'`]#["'`]/, 'link fallback "#"'],
      [/canonicalUrl\s*(\?\?|\|\|)/, "canonicalUrl fallback"],
      [/homeDiscoveryFallbackRoutes/, "discovery fallback routes"],
      [/getBusinessUrl\([^)]*,\s*(urls\.|businessUrls\.list)/, "getBusinessUrl list fallback"],
    ];

    for (const file of sourceFiles(resolve(root, "src"))) {
      const source = readFileSync(file, "utf8");
      for (const [pattern, label] of patterns) {
        if (pattern.test(source)) {
          offenders.push(`${file.slice(root.length + 1)}: ${label}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it("keeps useBusinessNavigation.getBusinessUrl from returning the list", () => {
    const source = read("src/core/business/hooks/useBusinessNavigation.ts");
    const getBusinessUrlBody = source.slice(source.indexOf("const getBusinessUrl"));

    expect(getBusinessUrlBody).toContain("return null;");
    expect(getBusinessUrlBody).not.toContain("return businessUrls.list;");
  });
});
