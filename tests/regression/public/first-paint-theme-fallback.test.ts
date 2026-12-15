import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

describe("refresh first paint", () => {
  it("applies the persisted theme before React through the CSP-aligned same-origin bootstrap", () => {
    const html = read("index.html");
    const themeInit = read("public/theme-init.js");
    const themeHook = read("src/shared/hooks/useTheme.ts");
    const vercelConfig = JSON.parse(read("vercel.json")) as {
      headers?: Array<{
        headers?: Array<{ key?: string; value?: string }>;
      }>;
    };
    const csp = vercelConfig.headers
      ?.flatMap((entry) => entry.headers ?? [])
      .find((header) => header.key === "Content-Security-Policy")?.value;
    const scriptSrc =
      csp
        ?.split(";")
        .map((directive) => directive.trim())
        .find((directive) => directive.startsWith("script-src ")) ?? "";

    expect(html).toContain(
      '<html lang="pt-BR" class="light" data-theme-storage-key="acheguese-theme" data-accessibility-high-contrast-storage-key="accessibility-high-contrast" data-accessibility-font-size-storage-key="accessibility-font-size">',
    );
    expect(html).toContain(
      '<script src="/theme-init.js" data-theme-bootstrap></script>',
    );
    expect(html.indexOf("data-theme-bootstrap")).toBeLessThan(
      html.indexOf('<script type="module" src="/src/main.tsx"></script>'),
    );
    expect(html).not.toMatch(/<script data-theme-bootstrap>[\s\S]*?<\/script>/);
    expect(fs.existsSync(path.join(ROOT, "public/theme-init.js"))).toBe(true);

    expect(themeInit).toContain("root.dataset.themeStorageKey");
    expect(themeInit).toContain("window.localStorage.getItem(storageKey)");
    expect(themeInit).toContain('root.classList.toggle("dark", isDark)');
    expect(themeInit).toContain('root.classList.toggle("light", !isDark)');

    expect(scriptSrc).toContain("'self'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toMatch(/'sha256-[A-Za-z0-9+/]+=*'/);

    expect(themeHook).toContain("document.documentElement.dataset.themeStorageKey");
    expect(themeHook).toContain("useLayoutEffect");
    expect(themeHook).not.toContain('localStorage.getItem("acheguese-theme")');
    expect(themeHook).not.toContain('localStorage.setItem("acheguese-theme"');
  });

  it("keeps the routed first paint passive without a redundant shell loading step", () => {
    const appRuntime = read("src/app/components/AppRuntime.tsx");
    const fullShell = read("src/app/components/FullAppRuntimeShell.tsx");
    const sessionShell = read("src/app/components/SessionProfileRuntimeShell.tsx");
    const passive = read("src/shared/components/loading/PassivePageFallback.tsx");
    const passiveImport =
      'import { PassivePageFallback } from "@/shared/components/loading/PassivePageFallback";';
    const passiveSuspense = "<Suspense fallback={<PassivePageFallback />}>";

    expect(appRuntime).toContain(passiveImport);
    expect(appRuntime).toContain(passiveSuspense);
    expect(appRuntime).not.toContain("RuntimeLoadingFallback");

    expect(fullShell).toContain(
      'import SessionProfileRuntimeShell from "@/app/components/SessionProfileRuntimeShell";',
    );
    expect(fullShell).toContain("<SessionProfileRuntimeShell />");
    expect(fullShell).not.toContain(passiveImport);
    expect(fullShell).not.toContain(
      'import("@/app/components/SessionProfileRuntimeShell")',
    );

    expect(sessionShell).toContain(passiveImport);
    expect(sessionShell).toContain(passiveSuspense);

    expect(passive).toContain("min-h-screen bg-background");
    expect(passive).not.toContain("Loader2");
    expect(passive).not.toContain("animate-spin");
    expect(passive).not.toContain("setTimeout");
  });

  it("follows the system theme without a stored choice and keeps territory dark", () => {
    const themeInit = read("public/theme-init.js");
    const themeHook = read("src/shared/hooks/useTheme.ts");
    const css = read("src/index.css");
    const homeCss = read("src/app/pages/TerritoryEntryPage.css");
    expect(themeInit).toContain('window.matchMedia("(prefers-color-scheme: dark)")');
    expect(themeHook).toContain('window.matchMedia("(prefers-color-scheme: dark)")');
    expect(themeHook).toContain("userChoseRef");
    expect(css).toContain(".dark {");
    expect(css).toContain("--territory-canvas: 178 32% 8%");
    expect(css).toContain("color-scheme: dark");
    expect(homeCss).not.toContain("right: -1.15rem");
    expect(homeCss).not.toContain("right: -0.65rem");
    expect(homeCss).toContain("@media (forced-colors: active)");
  });
});
