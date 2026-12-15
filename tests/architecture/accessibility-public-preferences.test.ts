import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ACCESSIBILITY_STORAGE_KEYS } from "@/shared/accessibility/preferences";

const ROOT = process.cwd();
const read = (relativePath: string) =>
  fs.readFileSync(path.join(ROOT, relativePath), "utf8");

describe("accessibility preferences on public surfaces", () => {
  it("applies persisted preferences before first paint, keys in parity with the owner", () => {
    const html = read("index.html");
    const bootstrap = read("public/theme-init.js");
    const owner = read("src/shared/accessibility/preferences.ts");

    // Chaves declaradas no HTML (padrao do tema) sao exatamente as do
    // modulo dono: bootstrap nao inventa chave propria.
    expect(html).toContain(
      `data-accessibility-high-contrast-storage-key="${ACCESSIBILITY_STORAGE_KEYS.highContrast}"`,
    );
    expect(html).toContain(
      `data-accessibility-font-size-storage-key="${ACCESSIBILITY_STORAGE_KEYS.fontSize}"`,
    );
    expect(bootstrap).toContain(
      "root.dataset.accessibilityHighContrastStorageKey",
    );
    expect(bootstrap).toContain("root.dataset.accessibilityFontSizeStorageKey");
    // (a chave de alto contraste coincide com o nome da classe)
    expect(bootstrap).not.toContain(
      `"${ACCESSIBILITY_STORAGE_KEYS.fontSize}"`,
    );

    // Classes do bootstrap espelham as do dono.
    for (const className of [
      "accessibility-high-contrast",
      "accessibility-font-large",
      "accessibility-font-extra-large",
    ]) {
      expect(owner).toContain(`"${className}"`);
      expect(bootstrap).toContain(`"${className}"`);
    }
    expect(bootstrap).toContain('fontSize === "large"');
    expect(bootstrap).toContain('fontSize === "extra-large"');

    // Bootstrap roda antes do bundle React.
    expect(html.indexOf("data-theme-bootstrap")).toBeLessThan(
      html.indexOf('<script type="module" src="/src/main.tsx"></script>'),
    );
  });

  it("keeps public shell and full provider in sync across tabs, before paint", () => {
    const publicShell = read("src/app/components/PublicRuntimeShell.tsx");
    const provider = read(
      "src/shared/components/accessibility/AccessibilityProvider.tsx",
    );
    const owner = read("src/shared/accessibility/preferences.ts");

    expect(owner).toContain("export function subscribeAccessibilityPreferences");
    expect(owner).toContain('"storage"');

    // Publico: reafirma antes da pintura e acompanha outra aba, sem
    // montar o provider (bundle enxuto).
    expect(publicShell).toContain("useLayoutEffect");
    expect(publicShell).toContain("subscribeAccessibilityPreferences");
    expect(publicShell).not.toContain("<AccessibilityProvider");

    // Completo: aplica antes da pintura e reflete mudanca de outra aba
    // no estado (menu/conta nao ficam com valor velho).
    expect(provider).toContain("useLayoutEffect");
    expect(provider).toContain("subscribeAccessibilityPreferences");
    expect(provider).toContain("setIsHighContrast(next.isHighContrast)");
    expect(provider).toContain("setFontSize(next.fontSize)");
  });
});
