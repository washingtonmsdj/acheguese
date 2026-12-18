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
    expect(script).toContain("setAttribute(\n        'href'");
  });
});

import {
  OFFLINE_ALERTS_CACHE_PATH,
  OFFLINE_CONTACTS_CACHE_PATH,
  OFFLINE_CRITICAL_CACHE_NAME,
  parseCriticalData,
  sanitizeCriticalData,
} from "../../src/shared/offline/criticalData";

describe("offline critical data honesty (onda 313B)", () => {
  const settingsPage = fs.readFileSync(
    path.join(ROOT, "src/app/pages/OfflineSettingsPage.tsx"),
    "utf8",
  );
  const hook = fs.readFileSync(
    path.join(ROOT, "src/shared/hooks/useOfflineMode.ts"),
    "utf8",
  );

  it("never presents example contacts, alerts or building as the user's", () => {
    for (const source of [html, script, settingsPage]) {
      expect(source).not.toContain("3333-4444");
      expect(source).not.toContain("9999-8888");
      expect(source).not.toContain("Edificio Vitoria");
      expect(source).not.toContain("Falta de água programada");
      expect(source).not.toContain("localconnect-critical-v1");
    }
    expect(html).toContain('id="portaria-phone">Não informado</a>');
    expect(html).toContain('id="sindico-phone">Não informado</a>');
    expect(script).toContain("removeAttribute('href')");
  });

  it("writes exactly the cache entries the offline page reads", () => {
    // Antes: settings gravava só em localStorage e offline.js lia um
    // Cache Storage que ninguém gravava — o contato real nunca chegava
    // e o de exemplo sempre aparecia, com toast de sucesso.
    expect(script).toContain(`'${OFFLINE_CRITICAL_CACHE_NAME}'`);
    expect(script).toContain(`'${OFFLINE_CONTACTS_CACHE_PATH}'`);
    expect(script).toContain(`'${OFFLINE_ALERTS_CACHE_PATH}'`);
    expect(hook).toContain("cache.put(");
    expect(hook).toContain("OFFLINE_CONTACTS_CACHE_PATH");
    expect(hook).toContain("OFFLINE_ALERTS_CACHE_PATH");
    expect(hook).not.toContain("cacheNames.map");
  });

  it("treats empty, corrupt or mock-only packages as no data", () => {
    expect(sanitizeCriticalData(null)).toBeNull();
    expect(sanitizeCriticalData({})).toBeNull();
    expect(
      sanitizeCriticalData({
        emergencyContacts: { portaria: "  ", sindico: "", emergencia: "190 / 193" },
        importantAlerts: [],
        buildingInfo: { name: "", address: "", cep: "" },
      }),
    ).toBeNull();
    expect(parseCriticalData("{corrompido")).toBeNull();
    expect(parseCriticalData("{}")).toBeNull();
    expect(parseCriticalData(null)).toBeNull();
  });

  it("keeps real user data, trimmed, and drops empty alerts", () => {
    const data = sanitizeCriticalData({
      emergencyContacts: { portaria: " (71) 3000-0000 ", sindico: "" },
      importantAlerts: [
        { id: "1", title: " ", content: "", date: "", type: "" },
        { title: "Aviso real", content: "Texto", date: "01/01/2027" },
      ],
      buildingInfo: { name: " Ed. Real ", address: "", cep: "" },
    });
    expect(data?.emergencyContacts.portaria).toBe("(71) 3000-0000");
    expect(data?.emergencyContacts.emergencia).toBe("190 / 193");
    expect(data?.importantAlerts).toHaveLength(1);
    expect(data?.importantAlerts[0].title).toBe("Aviso real");
    expect(data?.buildingInfo.name).toBe("Ed. Real");
  });
});
