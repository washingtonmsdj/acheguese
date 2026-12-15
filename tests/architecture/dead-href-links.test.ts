import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

function productionSources(): Array<{ file: string; source: string }> {
  const results: Array<{ file: string; source: string }> = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "__tests__") walk(full);
      } else if (
        /\.(ts|tsx)$/.test(entry.name) &&
        !/\.(spec|test)\.(ts|tsx)$/.test(entry.name)
      ) {
        results.push({
          file: path.relative(ROOT, full),
          source: fs.readFileSync(full, "utf8"),
        });
      }
    }
  };
  walk(path.join(ROOT, "src"));
  return results;
}

describe("dead href links", () => {
  it("has no placeholder, empty or javascript: link destinations", () => {
    const offenders: string[] = [];
    // Fallback `?? "#"` é coberto pelo guard do patch de destino fingido;
    // aqui travamos destino morto escrito direto no JSX/dados.
    const deadDestination =
      /(?:href|to)\s*=\s*(?:\{\s*)?["'`](#|javascript:[^"'`]*|)["'`]/i;
    for (const { file, source } of productionSources()) {
      if (deadDestination.test(source)) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });

  it("every literal in-page anchor has a target id somewhere in src", () => {
    const sources = productionSources();
    const ids = new Set<string>();
    for (const { source } of sources) {
      for (const match of source.matchAll(/\bid="([\w-]+)"/g)) {
        ids.add(match[1]);
      }
    }
    const missing: string[] = [];
    for (const { file, source } of sources) {
      for (const match of source.matchAll(/href="#([\w-]+)"/g)) {
        if (!ids.has(match[1])) missing.push(`${file} -> #${match[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("discussion previews switch to the feed instead of anchoring to an unmounted post", () => {
    const surface = read(
      "src/core/community-feed/components/CommunityOverviewSurface.tsx",
    );
    // O artigo #post-<id> só monta na aba Feed; nas vistas de discussões a
    // âncora pura não tinha alvo. O clique precisa trocar de vista antes.
    expect(surface).not.toContain("href={`#post-${post.id}`}");
    expect(surface).toContain("onSelectPost(post.id)");
    expect(surface).toContain("handleSelectDiscussionPost");
    expect(surface).toContain('handleViewChange("feed")');
    expect(surface).toContain("id={`post-${post.id}`}");
    expect(surface).toContain("tabIndex={-1}");
  });

  it("business signup landing provides the skip-link target", () => {
    const landing = read(
      "src/modules/business/pages/EmpresasCadastroLandingPage.tsx",
    );
    // Dono unico do skip e o shell (SkipToContent); o header nao duplica.
    const header = read("src/app/components/auth/AuthBrandHeader.tsx");
    expect(header).not.toContain('href="#main-content"');
    expect(
      read("src/shared/components/accessibility/SkipToContent.tsx"),
    ).toContain('#main-content');
    expect(landing).toContain('<main id="main-content" tabIndex={-1}>');
    // Na Central o marco é do CentralLayout; duplicar o id na página
    // quebraria a âncora nas duas rotas.
    expect(read("src/modules/business/pages/CriarEmpresaPage.tsx")).not.toContain(
      'id="main-content"',
    );
  });

  it("pagination links cannot be rendered without a destination", () => {
    const pagination = read("src/shared/components/ui/pagination.tsx");
    expect(pagination).toContain("href: string;");
    expect(pagination).toContain('Omit<React.ComponentProps<"a">, "href">');
  });
});
