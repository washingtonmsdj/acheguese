import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const canonicalDocs = [
  "README.md",
  "docs/README.md",
  "docs/FEATURE-MAP.md",
  "docs/SCREEN-MAP.md",
  "docs/05-ux/HOME-SPEC.md",
  "docs/05-ux/HOME-INVENTORY.md",
] as const;

describe("MVP lifecycle documentation SSOT", () => {
  const platformRegistry = read("src/shared/config/platformCapabilityRegistry.ts");

  it("keeps messaging and notifications active and independent from product modules", () => {
    for (const capability of ["messaging", "notifications"]) {
      const block =
        platformRegistry.match(
          new RegExp(`\\n  ${capability}: \\{[\\s\\S]*?\\n  \\},`),
        )?.[0] ?? "";
      expect(block).toContain('status: "active"');
      expect(block).not.toContain("dependsOnProductModules");
    }
  });

  it("keeps canonical living docs aligned with active platform ownership", () => {
    const combined = canonicalDocs.map(read).join("\n");
    expect(combined).not.toContain("`messaging=false`");
    expect(combined).not.toContain("`notifications=false`");
    // Só reprova declaração de pausa das próprias capabilities; "se Business
    // for pausado" na mesma linha é o comportamento correto, não divergência.
    expect(combined).not.toMatch(
      /Mensagens e Notificações[^.\n]{0,40}\b(estão|permanecem|continuam|ficam)\s+pausad/i,
    );
    expect(combined).toContain("Mensagens");
    expect(combined).toContain("Notificações");
  });

  it("documents that pausing a vertical cannot disable platform capabilities", () => {
    const rootReadme = read("README.md");
    expect(rootReadme).toContain("Pausar um domínio remove apenas suas contribuições");
    expect(rootReadme).toContain("não desativa capabilities horizontais da plataforma");
  });
});

const lifecycleDocs = [
  "docs/02-domain/TAXONOMY_SSOT.md",
  "docs/03-architecture/ARCHITECTURE.md",
] as const;

const searchDocs = [
  "docs/06-navigation/NAVIGATION-SYSTEM.md",
  "docs/07-modules/SEARCH_SSOT.md",
] as const;

/** Extrai `chave: { status: "..." }` do registry executável (SSOT). */
function productModuleStatuses(): Record<string, "active" | "paused"> {
  const source = read("src/app/config/productModuleRegistry.ts");
  const entries = [
    ...source.matchAll(/^ {2}(\w+): \{[^}]*?status: "(active|paused)"/gms),
  ].map((match) => [match[1], match[2]] as const);
  return Object.fromEntries(entries) as Record<string, "active" | "paused">;
}

/** Extrai bucket -> módulo de PROVIDER_PRODUCT_MODULE em searchProviderScope. */
function searchBucketModules(): Record<string, string> {
  const source = read("src/app/config/searchProviderScope.ts");
  const block = source.match(/PROVIDER_PRODUCT_MODULE[^=]*= \{([\s\S]*?)\};/)?.[1] ?? "";
  const entries = [...block.matchAll(/^\s*(\w+): "(\w+)",$/gm)].map(
    (match) => [match[1], match[2]] as const,
  );
  return Object.fromEntries(entries);
}

describe("docs vivos de lifecycle/search derivam do registry (sem corte antigo)", () => {
  const statuses = productModuleStatuses();
  const activeKeys = Object.keys(statuses).filter(
    (key) => statuses[key] === "active",
  );

  it("parser do registry não aprova vazio", () => {
    expect(Object.keys(statuses).length).toBeGreaterThan(15);
    expect(activeKeys.length).toBeGreaterThan(0);
    expect(Object.keys(searchBucketModules()).length).toBeGreaterThan(5);
  });

  it("TAXONOMY/ARCHITECTURE nomeiam todo domínio ativo e nenhum como pausado", () => {
    for (const doc of lifecycleDocs) {
      const content = read(doc);
      expect(content.length, doc).toBeGreaterThan(0);
      for (const key of activeKeys) {
        expect(content, `${doc} deve nomear \`${key}\` ativo`).toContain(
          `\`${key}\``,
        );
        expect(
          content,
          `${doc} não pode declarar ${key} pausado`,
        ).not.toMatch(
          new RegExp(`\\\`${key}\\\`[^\\n.]{0,40}\\bpausad`, "i"),
        );
      }
      expect(content, doc).not.toMatch(/somente `business`/i);
      expect(content, doc).not.toMatch(/único domínio de produto ativo/i);
      expect(content, doc).not.toMatch(/ambas permanecem pausadas/i);
    }
  });

  it("docs de Search nomeiam todo bucket de domínio ativo (derivado do scope)", () => {
    const bucketModules = searchBucketModules();
    const activeBuckets = Object.entries(bucketModules).filter(
      ([, moduleKey]) => statuses[moduleKey] === "active",
    );
    expect(activeBuckets.length).toBeGreaterThan(0);
    for (const doc of searchDocs) {
      const content = read(doc);
      expect(content.length, doc).toBeGreaterThan(0);
      for (const [bucket, moduleKey] of activeBuckets) {
        expect(content, `${doc} deve nomear bucket \`${bucket}\``).toContain(
          `\`${bucket}\``,
        );
        expect(content, `${doc} deve nomear módulo \`${moduleKey}\``).toContain(
          `\`${moduleKey}\``,
        );
      }
      expect(content, doc).not.toMatch(/autoriza apenas Business/i);
      expect(content, doc).not.toMatch(
        /(Serviços|Eventos)[^\n]*providers pausados/i,
      );
    }
  });
});
