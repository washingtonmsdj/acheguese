import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

function tsxFiles(dir: string): string[] {
  return readdirSync(resolve(root, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return tsxFiles(path);
      return entry.name.endsWith(".tsx") && !entry.name.includes(".spec.")
        ? [path]
        : [];
    },
  );
}

// Marco main e sempre o elemento nativo <main>: role="main" num <main> e
// redundante, e num <div> esconde quem e o dono do marco. Nas rotas
// canonicas o shell TerritoryVivo e um <div id="main-content"> sem marco,
// entao a pagina continua dona do <main> — converter, nunca so remover.
describe("role main duplicado", () => {
  it("nenhum role=main em src: marco so pelo elemento nativo", () => {
    const offenders = tsxFiles("src").filter((file) =>
      /role\s*=\s*(?:"main"|'main'|\{\s*["'`]main["'`]\s*\})/.test(read(file)),
    );
    expect(offenders).toEqual([]);
  });

  it("categoria: main nativo sem role redundante", () => {
    const page = read("src/core/business/pages/CategoryBusinessPage.tsx");
    expect(page).toMatch(/<main\s+className="max-w-7xl[^"]*">/);
    expect(page.match(/<main\b/g)).toHaveLength(1);
  });

  it("comunidade: gates sao main nativo, nao div com role", () => {
    const page = read("src/core/community-feed/pages/ComunidadePage.tsx");
    // Login obrigatorio + gate do portal; o feed montado usa o <main> da
    // CommunityOverviewSurface. Estados mutuamente exclusivos: um marco
    // por vez, nunca dois simultaneos.
    expect(page.match(/<main\b/g)).toHaveLength(2);
    expect(page.match(/<\/main>/g)).toHaveLength(2);
    expect(
      read("src/core/community-feed/components/CommunityOverviewSurface.tsx"),
    ).toMatch(/<main\s+className=/);
  });

  it("problemas: pagina e main nativo, nao div com role", () => {
    const page = read("src/modules/community-issues/pages/ProblemasPage.tsx");
    expect(page).toContain('<main className="min-h-screen bg-background">');
    expect(page.match(/<main\b/g)).toHaveLength(1);
    expect(page.match(/<\/main>/g)).toHaveLength(1);
  });

  it("shell TerritoryVivo segue div sem marco: filho e dono do main", () => {
    // Ratchet do residual: se o shell virar <main>, este teste reprova e
    // obriga reclassificar os <main> dos filhos para nao aninhar marco.
    const layout = read("src/app/components/AppLayoutSidebar.tsx");
    expect(layout).toMatch(
      /usesTerritoryVivoShell[\s\S]*?<div\s+id=\{accountUsesSettingsShell \? undefined : "main-content"\}/,
    );
  });
});
