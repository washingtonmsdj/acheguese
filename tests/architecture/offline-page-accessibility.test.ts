import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const html = fs.readFileSync(path.join(ROOT, "public/offline.html"), "utf8");
const script = fs.readFileSync(path.join(ROOT, "public/offline.js"), "utf8");
const owner = fs.readFileSync(
  path.join(ROOT, "src/shared/accessibility/preferences.ts"),
  "utf8",
);

function ownerStorageKey(name: "highContrast" | "fontSize"): string {
  const match = owner.match(new RegExp(`${name}:\\s*"([^"]+)"`));
  if (!match) throw new Error(`chave ${name} não encontrada no dono`);
  return match[1];
}

describe("offline page accessibility", () => {
  it("declares the owner's storage keys in data-* and reads them via dataset", () => {
    expect(html).toContain(
      `data-accessibility-high-contrast-key="${ownerStorageKey("highContrast")}"`,
    );
    expect(html).toContain(
      `data-accessibility-font-size-key="${ownerStorageKey("fontSize")}"`,
    );
    expect(script).toContain("dataset.accessibilityHighContrastKey");
    expect(script).toContain("dataset.accessibilityFontSizeKey");
    // Sem literal de chave no JS: a chave mora no dono e no data-*.
    // (A classe CSS de alto contraste tem o mesmo nome da chave; o que se
    // proíbe é ler o storage com literal em vez da variável do dataset.)
    expect(script).not.toMatch(/getItem\(\s*['"]/);
    expect(script).not.toContain(`'${ownerStorageKey("fontSize")}'`);
  });

  it("applies saved preferences before paint with a synchronous external script", () => {
    // CSP é script-src 'self': inline seria bloqueado e defer pintaria no
    // padrão antes de aplicar fonte grande/alto contraste.
    expect(html).toContain('<script src="/offline.js"></script>');
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
    expect(script).toContain("applyAccessibilityPreferences();");
    expect(script).toContain("'accessibility-high-contrast'");
    expect(script).toContain("'accessibility-font-large'");
    expect(script).toContain("'accessibility-font-extra-large'");
    expect(script).toContain("addEventListener('storage'");
  });

  it("scales text with the saved font size instead of fixed px", () => {
    expect(html).toContain("html.accessibility-font-large");
    expect(html).toContain("font-size: 118%");
    expect(html).toContain("html.accessibility-font-extra-large");
    expect(html).toContain("font-size: 136%");
    expect(html).not.toMatch(/font-size:\s*[\d.]+px/);
  });

  it("keeps high contrast, reduced motion and forced colors legible", () => {
    expect(html).toContain("html.accessibility-high-contrast body");
    expect(html).toContain("html.accessibility-high-contrast h1");
    expect(html).toContain("@media (prefers-reduced-motion: reduce)");
    expect(html).toContain("animation: none");
    expect(html).toContain("@media (forced-colors: active)");
    expect(html).toContain("background: Canvas");
    expect(html).toContain("color: CanvasText");
    expect(html).toContain(".btn:focus-visible");
  });

  it("does not re-announce the live region or use window.alert", () => {
    expect(script).toContain("lastOnlineState");
    expect(script).toContain("if (isOnline === lastOnlineState) return;");
    expect(script).not.toContain("window.alert");
    expect(html).toContain('id="reconnect-feedback"');
    expect(html).toContain('aria-live="polite"');
  });

  it("exposes emergency phones as tel links with accented copy", () => {
    expect(html).toContain('href="tel:190"');
    expect(html).toContain('href="tel:193"');
    expect(html).toContain("Você está offline");
    expect(html).toContain("Contatos de emergência");
    expect(html).not.toContain("Voce esta");
    expect(script).toContain("Você está offline");
    // Só números públicos e reais: nada de telefone inventado.
    expect(html).not.toMatch(/tel:\(?\d{8,}/);
  });
});
