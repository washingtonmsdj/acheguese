import { readFileSync, readdirSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

function tsxFiles(dir: string): string[] {
  return readdirSync(resolve(root, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const path = join(dir, entry.name).split(sep).join("/");
      if (entry.isDirectory()) return tsxFiles(path);
      return entry.name.endsWith(".tsx") && !entry.name.includes(".spec.")
        ? [path]
        : [];
    },
  );
}

describe("skip link e marcos main", () => {
  it("todo alvo de skip declarado e focavel programaticamente", () => {
    const offenders: string[] = [];
    for (const file of tsxFiles("src")) {
      const source = read(file);
      for (const match of source.matchAll(
        /<(?:main|div|section)\b[^>]*\bid="(?:main-content|conteudo|pt-content|bd-content)"[^>]*>/gs,
      )) {
        if (!match[0].includes("tabIndex")) offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("um dono de skip por superficie: sem ancora duplicada nas paginas", () => {
    // Ancora propria so onde o shell nao monta o skip global: portal do
    // Nordeste, pre-lancamento e a entrada territorial aposentada.
    const ownSkipOwners = new Set([
      "src/app/pages/NordesteShell.tsx",
      "src/app/pages/PreLaunchLandingPage.tsx",
      "src/app/pages/TerritoryEntryPage.tsx",
      "src/shared/components/accessibility/SkipToContent.tsx",
    ]);
    const offenders = tsxFiles("src").filter(
      (file) =>
        !ownSkipOwners.has(file) &&
        /Pular para o conteúdo|Ir para o conteúdo/.test(read(file)),
    );
    expect(offenders).toEqual([]);
  });

  it("shells montam o skip global sem duplicar nas rotas com ancora propria", () => {
    expect(read("src/app/components/FullAppRuntimeShell.tsx")).toContain(
      "<SkipToContent />",
    );
    const publicShell = read("src/app/components/PublicRuntimeShell.tsx");
    expect(publicShell).toContain("PUBLIC_ROUTES_WITHOUT_OWN_SKIP_LINK");
    expect(publicShell).toContain("<SkipToContent />");
    for (const path of ["/como-funciona", "/status", "/termos"]) {
      expect(publicShell).toContain(`"${path}"`);
    }
  });

  it("skip global nao paga UI kit, respeita reduced-motion e tem fallback de marco", () => {
    const skip = read("src/shared/components/accessibility/SkipToContent.tsx");
    expect(skip).not.toContain("components/ui/button");
    expect(skip).toContain("[data-skip-target]");
    expect(skip).toContain('querySelector<HTMLElement>("main")');
    expect(skip).toContain("prefers-reduced-motion: reduce");
  });

  it("layout nao aninha main nas rotas em que o filho e dono do marco", () => {
    const layout = read("src/app/components/AppLayoutSidebar.tsx");
    expect(layout).toContain("hideSidebarChildOwnsMain");
    expect(layout).toContain(
      'id={hideSidebarChildOwnsMain ? undefined : "main-content"}',
    );
    expect(read("src/app/pages/TerritoryPortalPage.tsx")).toContain(
      "data-skip-target",
    );
    expect(
      read("src/modules/business/company/pages/TerritoryBusinessDetail.tsx"),
    ).toContain("data-skip-target");
  });
});
