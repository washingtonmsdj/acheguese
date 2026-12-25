import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Doc vivo não pode declarar o corte de lifecycle antigo.
 *
 * A decisão do dono de 2026-12-13 ativou `gastronomy`, `services` e
 * `events` ao lado de `business` (o portal é a verdade pública, registrado
 * em `productModuleRegistry.ts`), mas docs vivos restantes seguiam dizendo
 * "Business é o único domínio ativo", "Gastronomy quando for reativada" e
 * "Search: Business é o único provider" — enquanto `searchProviderScope.ts`
 * já autoriza `businesses`, `professionals` e `events`. Quem lê o doc
 * conclui que Serviços/Eventos/Gastronomia estão pausados e pode "corrigir"
 * código ativo para o corte errado.
 *
 * Este guard deriva o corte do registry executável (SSOT) e varre TODOS os
 * docs vivos (mesma árvore do guard de links: `docs/` fora de
 * `10-archive/`, `checkpoints/` e `catalogo-conceitos/`, mais README e
 * SECURITY da raiz), não uma lista manual: doc novo nasce coberto e a
 * próxima ativação/pausa reprova qualquer doc que volte a declarar um
 * corte divergente. Afirmação verdadeira continua permitida: Map/Nearby
 * têm só o provider Business (escopo próprio), Messaging só o provider
 * Business Direct — o que reprova é domínio único, provider de Search
 * único e vertical ativa tratada como pausada.
 */

const ROOT = process.cwd();
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

const EXCLUDED_SEGMENTS = new Set([
  "10-archive",
  "catalogo-conceitos",
  "checkpoints",
]);

function livingDocs(): string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!EXCLUDED_SEGMENTS.has(entry.name)) walk(join(dir, entry.name));
      } else if (entry.name.endsWith(".md")) {
        found.push(relative(ROOT, join(dir, entry.name)).split(sep).join("/"));
      }
    }
  };
  walk(resolve(ROOT, "docs"));
  return [...found, "README.md", "SECURITY.md"].sort();
}

/** Extrai `chave: { status: "..." }` do registry executável (SSOT). */
function productModuleStatuses(): Record<string, "active" | "paused"> {
  const source = read("src/app/config/productModuleRegistry.ts");
  const entries = [
    ...source.matchAll(/^ {2}(\w+): \{[^}]*?status: "(active|paused)"/gms),
  ].map((match) => [match[1], match[2]] as const);
  return Object.fromEntries(entries) as Record<string, "active" | "paused">;
}

/** Bucket -> módulo de PROVIDER_PRODUCT_MODULE em searchProviderScope. */
function searchBucketModules(): Record<string, string> {
  const source = read("src/app/config/searchProviderScope.ts");
  const block =
    source.match(/PROVIDER_PRODUCT_MODULE[^=]*= \{([\s\S]*?)\};/)?.[1] ?? "";
  const entries = [...block.matchAll(/^\s*(\w+): "(\w+)",$/gm)].map(
    (match) => [match[1], match[2]] as const,
  );
  return Object.fromEntries(entries);
}

/** Rótulos pelos quais os docs chamam cada módulo (EN do código e PT). */
const MODULE_LABELS: Record<string, string[]> = {
  business: ["Business", "Empresas"],
  community: ["Community", "Comunidade"],
  gastronomy: ["Gastronomy", "Gastronomia"],
  services: ["Services", "Serviços"],
  classifieds: ["Classifieds", "Classificados"],
  touristPoints: ["Tourist Points", "Pontos Turísticos"],
  education: ["Education", "Educação"],
  jobs: ["Jobs", "Vagas"],
  events: ["Events", "Eventos"],
  mobility: ["Mobility", "Mobilidade"],
};

interface StaleClaim {
  doc: string;
  claim: string;
}

/**
 * Núcleo puro do guard (corte injetável para a prova negativa): devolve
 * toda afirmação de corte divergente do registry num documento.
 */
function findStaleClaims(
  doc: string,
  content: string,
  activeKeys: readonly string[],
  activeSearchBuckets: readonly string[],
): StaleClaim[] {
  const stale: StaleClaim[] = [];
  const activeLabels = activeKeys.flatMap((key) => MODULE_LABELS[key] ?? [key]);

  for (const line of content.split("\n")) {
    // "Business é o único domínio (de produto|público) ativo" com >1 ativo.
    if (
      activeKeys.length > 1 &&
      /únic[oa] (domínio|vertical)[^.\n]*ativ/i.test(line)
    ) {
      stale.push({ doc, claim: line.trim() });
      continue;
    }
    // "somente `business` está `active`" com >1 ativo.
    if (activeKeys.length > 1 && /somente `?\w+`? está `?active/i.test(line)) {
      stale.push({ doc, claim: line.trim() });
      continue;
    }
    // Lista fechada "vertical ativa: `business`" divergente do registry.
    const listed = line.match(/vertica(?:l|is) ativa(?:s)?:\s*([^\n;]+)/i);
    if (listed) {
      const keys = [...listed[1].matchAll(/`(\w+)`/g)].map((m) => m[1]);
      if (keys.length > 0 && keys.sort().join() !== [...activeKeys].sort().join()) {
        stale.push({ doc, claim: line.trim() });
        continue;
      }
    }
    // "Search ... único provider" com >1 bucket autorizado. Map/Nearby/
    // Messaging com provider único são verdade e não casam (sem "Search").
    if (
      activeSearchBuckets.length > 1 &&
      /search/i.test(line) &&
      /único provider/i.test(line)
    ) {
      stale.push({ doc, claim: line.trim() });
      continue;
    }
    // Vertical ativa tratada como pausada: "Gastronomy ... quando for
    // reativada", "URLs de Community, Services, Gastronomy ... vertical
    // pausada".
    if (/reativad|vertical pausada/i.test(line)) {
      const named = activeLabels.filter((label) =>
        new RegExp(`\\b${label}\\b`).test(line),
      );
      // "reativar vertical pausada" genérico não nomeia módulo ativo.
      if (named.length > 0 && /quando for reativad|URLs de/i.test(line)) {
        stale.push({ doc, claim: line.trim() });
      }
    }
  }
  return stale;
}

describe("docs vivos declaram o corte de lifecycle do registry", () => {
  const statuses = productModuleStatuses();
  const activeKeys = Object.keys(statuses).filter(
    (key) => statuses[key] === "active",
  );
  const activeSearchBuckets = Object.entries(searchBucketModules())
    .filter(([, module]) => statuses[module] === "active")
    .map(([bucket]) => bucket);

  it("deriva um corte não-vazio do registry (guard não aprova no vazio)", () => {
    expect(Object.keys(statuses).length).toBeGreaterThan(1);
    expect(activeKeys.length).toBeGreaterThan(0);
    expect(activeSearchBuckets.length).toBeGreaterThan(0);
    expect(livingDocs().length).toBeGreaterThan(10);
  });

  it("nenhum doc vivo declara domínio/provider único ou vertical ativa pausada", () => {
    const stale = livingDocs().flatMap((doc) =>
      findStaleClaims(doc, read(doc), activeKeys, activeSearchBuckets),
    );
    expect(stale).toEqual([]);
  });

  it("o doc de lifecycle nomeia todos os domínios ativos e buckets de Search", () => {
    const doc = read("docs/03-architecture/PRODUCT_MODULE_LIFECYCLE.md");
    for (const key of activeKeys) expect(doc).toContain(`\`${key}\``);
    for (const bucket of activeSearchBuckets) {
      expect(doc).toContain(`\`${bucket}\``);
    }
  });

  it("prova negativa: o núcleo reprova o corte antigo sintético", () => {
    const staleDoc = [
      "Business é o único domínio de produto ativo no primeiro release.",
      "- vertical ativa: `business`;",
      "- Search: buckets autorizados; Business é o único provider ativo;",
      "- Gastronomy pode depender de Business quando for reativada;",
      "- URLs de Community, Services, Gastronomy ou outra vertical pausada não recebem shell;",
    ].join("\n");
    const found = findStaleClaims(
      "sintetico.md",
      staleDoc,
      ["business", "gastronomy", "services", "events"],
      ["businesses", "professionals", "events"],
    );
    expect(found).toHaveLength(5);
    // Verdades do corte atual não reprovam.
    const honestDoc = [
      "- Map: Business é o único provider ativo no MVP;",
      "No MVP, Messaging registra somente o provider Business Direct.",
      "- verticais ativas: `business`, `gastronomy`, `services`, `events`;",
    ].join("\n");
    expect(
      findStaleClaims(
        "honesto.md",
        honestDoc,
        ["business", "gastronomy", "services", "events"],
        ["businesses", "professionals", "events"],
      ),
    ).toEqual([]);
  });
});
