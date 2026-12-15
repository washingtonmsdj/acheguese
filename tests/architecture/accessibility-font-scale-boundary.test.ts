import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

describe("accessibility presentation boundary", () => {
  it("applies persisted accessibility classes on the document root", () => {
    // Runtime unico delega ao shell completo (AccessibilityProvider) e
    // ao shell publico enxuto (modulo puro de preferencias, sem provider).
    const runtime = read("src/app/components/AppRuntime.tsx");
    const shell = read("src/app/components/FullAppRuntimeShell.tsx");
    // AppRuntime virou so o roteador lazy; quem monta a superficie
    // publica enxuta e o PublicRuntimeShell. Sem aplicar aqui, fonte
    // grande/alto contraste persistidos so valiam no runtime completo
    // e a home publica voltava ao padrao. O shell publico usa o modulo
    // puro de preferencias, sem montar o AccessibilityProvider.
    const publicShell = read("src/app/components/PublicRuntimeShell.tsx");
    const provider = read(
      "src/shared/components/accessibility/AccessibilityProvider.tsx",
    );

    expect(runtime).toContain("RoutedAppRuntime");
    expect(shell).toContain("<AccessibilityProvider>");
    expect(runtime).not.toContain("document.body");
    expect(publicShell).toContain("useLayoutEffect");
    expect(publicShell).toContain(
      "applyAccessibilityPreferences(\n        document.documentElement,\n        readAccessibilityPreferences(),",
    );
    expect(publicShell).toContain("subscribeAccessibilityPreferences");
    expect(publicShell).not.toContain("<AccessibilityProvider");
    expect(publicShell).not.toContain(
      "components/accessibility/AccessibilityProvider",
    );
    expect(provider).toContain(
      "applyAccessibilityPreferences(document.documentElement",
    );
    expect(publicShell).not.toContain(
      "applyAccessibilityPreferences(document.body",
    );
    expect(provider).not.toContain(
      "applyAccessibilityPreferences(document.body",
    );
  });

  it("scales rem-based hierarchy without flattening descendant font sizes", () => {
    const core = read("src/styles/accessibility-core.css");

    expect(core).toContain(".accessibility-font-large {");
    expect(core).toContain("font-size: 118% !important;");
    expect(core).toContain(".accessibility-font-extra-large {");
    expect(core).toContain("font-size: 136% !important;");
    expect(core).not.toContain(".accessibility-font-large *");
    expect(core).not.toContain(".accessibility-font-extra-large *");
    expect(core).not.toContain("font-size: inherit !important");
  });

  it("covers territory-vivo semantic tokens in high contrast mode", () => {
    const core = read("src/styles/accessibility-core.css");
    const requiredTokens = [
      "--territory-canvas: 0 0% 100%;",
      "--territory-surface: 0 0% 100%;",
      "--territory-ink: 0 0% 0%;",
      "--territory-muted: 0 0% 20%;",
      "--territory-brand: 0 0% 0%;",
      "--territory-sun: 48 100% 50%;",
      "--territory-border: 0 0% 20%;",
      "--territory-focus: 220 100% 35%;",
      "--territory-on-image: 0 0% 100%;",
    ];

    requiredTokens.forEach((token) => expect(core).toContain(token));
  });
});
