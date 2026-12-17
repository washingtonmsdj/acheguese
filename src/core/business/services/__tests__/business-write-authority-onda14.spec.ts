import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Ratchet de autoridade de escrita (Empresas C, onda 14; atualizado ondas 15-17).
 *
 * SSOT: cadastro/edicao/desativacao de empresa passam pelo broker
 * (business.mutations.ts -> ProfileRpcService -> profile-rpc) e a
 * resolucao de claim pelo admin-business-rpc. As escritas diretas
 * restantes nas tabelas do dashboard/claim dependem so de RLS e
 * estao represadas atras do #660; este spec caracteriza o conjunto
 * exato conhecido para que nenhum writer novo fora do broker entre
 * sem decisao explicita. Ao migrar um writer para o broker, remova
 * a entrada correspondente daqui no mesmo PR. Onda 15: o createProduct
 * legado de business.mutations.ts foi removido (businessCatalogService e
 * o unico writer de business_products) e a entrada correspondente saiu.
 * Onda 16: a varredura das 4 tabelas claim/dashboard cobre todo o src/
 * (antes so diretorios business: writer novo em outro modulo passava) e
 * enxerga .from<Tabela>(...) generico (forma usada nas leituras de
 * business.queries.ts, que um writer novo poderia copiar para evadir).
 * business_data continua varrido so nos diretorios business, onde a
 * autoridade e deste agregado; fora deles ha leitores legitimos. A
 * varredura generica revelou um 4o writer direto que o ratchet nao via:
 * business.profile-extension.ts atualizava colunas legadas de business_data
 * fora do broker, chamado pelo editor de perfil. Onda 17: esse writer
 * migrou para o broker (ProfileRpcService.updateBusiness, patch allowlist
 * subconjunto de BUSINESS_PATCH_KEYS da Edge; business_hours fora, SSOT e
 * o dashboard) e a lista de writers diretos de business_data nos
 * diretorios do agregado ficou vazia.
 */
const ROOT = process.cwd();
const SCAN_DIRS = [
  "src/core/business/services",
  "src/modules/business/dashboard",
  "src/modules/business/pages",
  "src/modules/business/hooks",
];
const TABLES = [
  "business_claims",
  "business_gallery",
  "business_products",
  "business_services",
] as const;

const KNOWN_DIRECT_WRITERS: Record<string, string[]> = {
  // requestClaim: insert/update direto em business_claims (so RLS).
  "src/core/business/services/BusinessClaimService.ts": ["business_claims"],
  // Dashboard fotos: insert/update/delete direto em business_gallery.
  "src/core/business/services/BusinessGalleryService.ts": ["business_gallery"],
  // Dashboard catalogo: insert/update/delete direto nas duas tabelas.
  "src/core/business/services/businessCatalogService.ts": [
    "business_products",
    "business_services",
  ],
};

function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const rel = join(dir, entry.name);
      if (entry.isDirectory()) {
        return entry.name === "__tests__" ? [] : walk(rel);
      }
      return /\.(ts|tsx)$/.test(entry.name) &&
        !/\.(spec|test)\.(ts|tsx)$/.test(entry.name)
        ? [rel]
        : [];
    },
  );
}

function directWriteTables(
  content: string,
  tables: readonly string[] = TABLES,
): string[] {
  const found = new Set<string>();
  const fromRe = new RegExp(
    `\\.from(?:<[^>]+>)?\\(\\s*["'\`](${tables.join("|")})["'\`]\\s*\\)`,
    "g",
  );
  for (const match of content.matchAll(fromRe)) {
    const start = match.index ?? 0;
    // Janela da cadeia: ate o proximo .from ou 600 chars.
    const rest = content.slice(start + match[0].length, start + 600);
    const nextFrom = rest.search(/\.from(?:<|\()/);
    const chain = nextFrom === -1 ? rest : rest.slice(0, nextFrom);
    if (/\.(insert|update|upsert|delete)\s*\(/.test(chain)) {
      found.add(match[1]);
    }
  }
  return [...found].sort();
}

describe("autoridade de escrita Business (dashboard/claim/cadastro)", () => {
  it("writers diretos fora do broker sao exatamente os conhecidos", () => {
    const actual: Record<string, string[]> = {};
    for (const file of walk("src")) {
      const tables = directWriteTables(readFileSync(join(ROOT, file), "utf8"));
      if (tables.length > 0) {
        actual[relative(ROOT, join(ROOT, file))] = tables;
      }
    }
    expect(actual).toEqual(KNOWN_DIRECT_WRITERS);

    // business_data: nenhum writer direto nos diretorios do agregado
    // (cadastro/edicao/desativacao/extensao de perfil sao broker;
    // leitura nao conta).
    const businessDataWriters: string[] = [];
    for (const dir of SCAN_DIRS) {
      for (const file of walk(dir)) {
        const tables = directWriteTables(
          readFileSync(join(ROOT, file), "utf8"),
          ["business_data"],
        );
        if (tables.length > 0) {
          businessDataWriters.push(relative(ROOT, join(ROOT, file)));
        }
      }
    }
    expect(businessDataWriters).toEqual([]);
  });

  it("cadastro/edicao/desativacao e resolucao de claim passam pelo broker", () => {
    const mutations = readFileSync(
      join(ROOT, "src/core/business/services/business.mutations.ts"),
      "utf8",
    );
    expect(mutations).toContain("ProfileRpcService.createBusiness");
    expect(mutations).toContain("ProfileRpcService.updateBusiness");
    expect(mutations).toContain("ProfileRpcService.deactivateBusiness");
    // Broker puro pos-onda 15: sem client Supabase nem acesso a tabela.
    expect(mutations).not.toMatch(/@\/integrations\/supabase/);
    expect(mutations).not.toMatch(/\.from(?:<|\()/);

    // Extensao de perfil (editor /conta/editar) tambem e broker desde a
    // onda 17: sem .update direto, leitura continua select.
    const extension = readFileSync(
      join(ROOT, "src/core/business/services/business.profile-extension.ts"),
      "utf8",
    );
    expect(extension).toContain("ProfileRpcService.updateBusiness");
    expect(extension).not.toMatch(/\.(insert|update|upsert|delete)\s*\(/);

    const admin = readFileSync(
      join(ROOT, "src/core/business/services/business.admin.ts"),
      "utf8",
    );
    expect(admin).toContain('action: "resolveClaim"');
    expect(admin).toContain('functionName: "admin-business-rpc"');
  });

  it("UI de cadastro/dashboard nao acessa tabela Supabase direto", () => {
    for (const dir of SCAN_DIRS.slice(1)) {
      for (const file of walk(dir)) {
        const content = readFileSync(join(ROOT, file), "utf8");
        expect(content, file).not.toMatch(/@\/integrations\/supabase/);
        expect(content, file).not.toMatch(
          /\.from(?:<[^>]+>)?\(\s*["']business_/,
        );
      }
    }
  });
});
