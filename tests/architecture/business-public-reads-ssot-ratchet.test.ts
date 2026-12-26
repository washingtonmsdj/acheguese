import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Ratchet SSOT das leituras publicas de Empresas (onda 16, lane Empresas B).
 *
 * Congela o inventario medido sobre a base empilhada
 * (efaa193e7 + erro!=vazio #17 + galeria/servicos fonte tipada onda 15):
 * nenhum site novo pode nascer; reducoes sao bem-vindas (baixar o baseline
 * no mesmo patch que remove o site). Nao remove filtro nenhum: literais
 * status="active" so saem apos confirmar a definicao da view
 * public_business_search no lote #660.
 *
 * Onda 21 (lane B, pos-fusao): baselines remensurados sobre a pilha
 * fundida completa (#17 -> fundido 15A+15B -> 16A rebaseado -> ratchet
 * 16B -> produtos 17B -> classe B 18B -> remocao legadas 19A -> ratchet
 * 19B -> getBusinessProfile morto 20B -> item19 fundido pos-pilha-B
 * 20C). Tetos que a fusao ja tinha baixado sem registro foram fechados
 * no valor real (literais status 23 -> 9, legadas <=1 -> 0, inventario
 * de exports 19 -> 17) e business_data dentro de core/business, que nao
 * tinha ratchet, foi congelado (11 arquivos/27 sites).
 */

const repoRoot = resolve(__dirname, "../..");
const srcRoot = resolve(repoRoot, "src");

function runtimeFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...runtimeFiles(full));
    } else if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !/\.(spec|test)\.(ts|tsx)$/.test(entry.name) &&
      entry.name !== "types.generated.ts"
    ) {
      out.push(full);
    }
  }
  return out;
}

const files = runtimeFiles(srcRoot).map((full) => ({
  path: relative(repoRoot, full).split("\\").join("/"),
  text: readFileSync(full, "utf8"),
}));

function countByFile(
  pattern: RegExp,
  include: (path: string) => boolean = () => true,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const file of files) {
    if (!include(file.path)) continue;
    const matches = file.text.match(pattern);
    if (matches) counts[file.path] = matches.length;
  }
  return counts;
}

/** Falha se surgir arquivo novo ou se algum arquivo passar do baseline. */
function expectRatchet(
  actual: Record<string, number>,
  baseline: Record<string, number>,
) {
  for (const [path, count] of Object.entries(actual)) {
    expect(
      baseline[path],
      `site novo fora do baseline SSOT: ${path} (${count})`,
    ).toBeDefined();
    expect(
      count,
      `${path} cresceu alem do baseline (${count} > ${baseline[path]})`,
    ).toBeLessThanOrEqual(baseline[path]);
  }
}

// Onda 26 (lane B): a forma anterior (<[^>]+> sem espaco/backtick) nao
// casava generico aninhado -- .from<Pick<Row, "col">>("business_data")
// em AdminGastronomyService:852 escapava e o baseline contava 4 onde ha
// 5 sites. Generico com um nivel de aninhamento, espacos e backtick
// contam igual: forma tipada nao e bypass do inventario.
const fromTable = (table: string) =>
  new RegExp(
    `\\.from(?:<(?:[^<>]|<[^<>]*>)*>)?\\s*\\(\\s*['"\`]${table}['"\`]\\s*\\)`,
    "g",
  );

describe("Business public reads SSOT ratchet (onda 16)", () => {
  it("galeria: leitura tipada unica, escrita so no servico de gestao", () => {
    // businessGallery.read.ts = unica leitura; BusinessGalleryService =
    // escritas de gestao (insert/update/delete). Nenhum outro arquivo pode
    // tocar a tabela: leitura publica nova consome listBusinessGalleryPhotos.
    expectRatchet(countByFile(fromTable("business_gallery")), {
      // Fusao onda 20 (item19 Empresas C pos-pilha B): 7 -> 10 no mesmo
      // dono — leitura da capa anterior + compensacao best-effort de
      // setFeatured e promocao pos-remocao, sem arquivo novo tocando a
      // tabela. Atomicidade real segue broker pos-#660 (contrato onda 16).
      // Onda 26 (Empresas C): 10 -> 12 no mesmo dono — conferencia +
      // promocao de capa quando a pre-leitura da remocao vem filtrada.
      "src/core/business/services/BusinessGalleryService.ts": 12,
      "src/core/business/services/businessGallery.read.ts": 1,
    });
  });

  it("servicos/produtos: fonte tipada unica no catalogo", () => {
    // businessCatalogService = leitores tipados + escritas do catalogo.
    // Fusao onda 20: business.mutations saiu do baseline — o createProduct
    // legado (writer duplicado) foi removido pelo item19 Empresas C e o
    // arquivo do broker nao acessa tabela. Query paralela nova falha.
    expectRatchet(countByFile(fromTable("business_services")), {
      "src/core/business/services/businessCatalogService.ts": 4,
    });
    expectRatchet(countByFile(fromTable("business_products")), {
      // Onda 17: getProducts/getProductsPage delegam a fonte tipada
      // (listProducts/listProductsPage); queries saiu do baseline e o
      // catalogo sobe 4 -> 5 pelo leitor paginado (total 7 -> 6 sites).
      "src/core/business/services/businessCatalogService.ts": 5,
    });
  });

  it("business_data fora de core/business: bypasses congelados", () => {
    // Inventario onda 14 violacao 4. Admin (governanca) e mobility
    // (pausado) sao plausiveis; landing/favoritos/vagas devem migrar para
    // fachada/view. Ate la: nenhum bypass novo, nenhum crescimento.
    // Onda 21: remensurado pos-fusao, baseline exato (10 arquivos/24
    // sites: A admin 4/9, C vitrine 4/9 pos-#660, D mobility 2/6).
    // Onda 26: recontagem honesta com fromTable corrigido (generico
    // aninhado) -- AdminGastronomyService tinha 5 sites, nao 4; total
    // real 10 arquivos/25 sites (A admin 4/10). Nao e crescimento: o
    // site sempre existiu, invisivel ao padrao anterior.
    expectRatchet(
      countByFile(
        fromTable("business_data"),
        (path) => !path.startsWith("src/core/business/"),
      ),
      {
        // Governanca/admin: plausivel, mas congelado.
        "src/core/admin/services/AdminGastronomyService.ts": 5,
        "src/core/admin/services/AdminProfileGovernanceLoaders.ts": 1,
        "src/core/admin/services/AdminProfileGovernanceService.ts": 1,
        "src/core/admin/services/AdminService.ts": 3,
        // Devem migrar para fachada/view publica. Onda 18: classe B
        // (favoritos identidade/contagem + vagas can_post_vagas) migrou
        // p/ businessIdentity.read em core/business; baseline 28 -> 24.
        "src/core/landing/services/LandingFeaturedService.ts": 4,
        "src/core/landing/services/landing.queries.ts": 1,
        "src/core/profiles/services/profile.external-data.queries.ts": 3,
        // Mobility pausado.
        "src/core/mobility/services/MotoboyAuthorizationService.ts": 4,
        "src/core/mobility/services/MotoboySourceResolverService.ts": 2,
      },
    );
  });

  it("business_data dentro de core/business: leitores restantes congelados", () => {
    // Onda 21 (pos-fusao): o ratchet so congelava bypasses FORA de
    // core/business; dentro do dominio a tabela crua nao tinha teto e
    // uma leitura legada nova em business.queries passaria invisivel.
    // Inventario real da pilha fundida: 11 arquivos/27 sites (queries
    // caiu p/ 5 com a remocao das legadas 19A e de getBusinessProfile
    // 20B). Leitura nova deve nascer na fonte tipada/fachada/view, nao
    // como site novo aqui; reducao baixa o baseline no mesmo patch.
    expectRatchet(
      countByFile(fromTable("business_data"), (path) =>
        path.startsWith("src/core/business/"),
      ),
      {
        "src/core/business/services/BusinessOwnershipService.ts": 1,
        "src/core/business/services/BusinessProvenanceService.ts": 1,
        "src/core/business/services/NetworkService.ts": 1,
        "src/core/business/services/business.admin.ts": 5,
        "src/core/business/services/business.profile-extension.ts": 1,
        "src/core/business/services/business.queries.ts": 5,
        "src/core/business/services/business.slug-queries.ts": 2,
        "src/core/business/services/businessIdentity.read.ts": 4,
        "src/core/business/services/gastronomy-runtime.queries.ts": 2,
        "src/core/business/services/gastronomy.favorites.queries.ts": 1,
        "src/core/business/services/gastronomy.queries.ts": 4,
      },
    );
  });

  it('literais status="active" em core/business nao crescem', () => {
    // Regra de visibilidade repetida (onda 14 violacao 3): a view
    // public_business_search deveria ser a autoridade. Remocao de literal
    // redundante so apos confirmar a definicao da view no lote #660;
    // este ratchet impede a regra de se espalhar enquanto isso.
    // Onda 21: baseline remensurado pos-fusao 23 -> 9 sites. Os literais
    // de business.queries (6), BusinessUrlService (3) e
    // BusinessMapQueryService (1) ja tinham virado PUBLIC_BUSINESS_STATUS
    // (SSOT 16A) e gastronomia caiu 7 -> 3, mas o teto velho permitia
    // todos voltarem sem falhar. Restam so os 9 abaixo.
    // Onda 24: os 9 restantes NAO sao visibilidade de business -- sao
    // status de anuncios (AdRepository, 3) e enum proprio de
    // gastronomy_profiles (6); businessVisibility.ts proibe confundi-los
    // com PUBLIC_BUSINESS_STATUS. Ficam congelados como estao; nao
    // migrar para a constante de business nem remover sem dono proprio.
    expectRatchet(
      // Onda 26: espacos/backtick contam igual (baseline segue 9).
      countByFile(
        /\.eq\(\s*['"`]status['"`]\s*,\s*['"`]active['"`]\s*\)/g,
        (path) => path.startsWith("src/core/business/"),
      ),
      {
        "src/core/business/promotions/repositories/AdRepositorySupabase.ts": 3,
        "src/core/business/services/gastronomy-runtime.queries.ts": 2,
        "src/core/business/services/gastronomy.favorites.queries.ts": 1,
        "src/core/business/services/gastronomy.queries.ts": 3,
      },
    );
  });

  it("legadas mortas homonimas removidas: teto zero, sem importador runtime", () => {
    // Onda 19 (lane B; remocao e da lane A, sem duplicar): business.queries
    // definia getBusinesses/getRecentBusinesses legadas (~215 linhas,
    // 3 leituras de business_data), homonimas das vivas da fachada
    // BusinessService, que delegam a getBusinessesList. Teto era <=1
    // p/ passar antes e depois da remocao do A. Onda 21 (pos-fusao, com
    // a remocao 19A ja na pilha): teto zero -- redefinir a legada,
    // importa-la em runtime ou re-exporta-la pela fachada falha aqui,
    // sem confundir com as homonimas vivas da fachada.
    const queries = files.find(
      (f) => f.path === "src/core/business/services/business.queries.ts",
    );
    expect(queries, "business.queries.ts nao encontrado").toBeDefined();
    for (const name of ["getBusinesses", "getRecentBusinesses"]) {
      const definitions =
        queries!.text.match(
          new RegExp(`export async function ${name}\\(`, "g"),
        )?.length ?? 0;
      expect(
        definitions,
        `${name} legado redefinido em business.queries.ts (teto zero pos-fusao)`,
      ).toBe(0);
      // Nenhum arquivo runtime importa a legada de business.queries
      // (import nomeado ou via namespace BusinessQueries.<name>).
      for (const file of files) {
        if (file.path.endsWith("business.queries.ts")) continue;
        // So o bloco de import/export-from conta: a fachada define
        // homonimas vivas proprias, que nao podem ser confundidas com
        // import da legada.
        for (const m of file.text.matchAll(
          /(?:import|export)\s*\{([^}]+)\}\s*from\s*["'][^"']*business\.queries["']/g,
        )) {
          const imported = m[1]
            .split(",")
            .map((p) => p.trim().split(/\s+as\s+/)[0]?.trim());
          expect(
            imported.includes(name),
            `${file.path} importa ${name} legado de business.queries; use a fachada BusinessService`,
          ).toBe(false);
        }
        expect(
          file.text.includes(`BusinessQueries.${name}(`),
          `${file.path} chama BusinessQueries.${name} legado; use a fachada`,
        ).toBe(false);
      }
    }
    // A fachada mantem as homonimas vivas delegando a lista canonica.
    const facade = files.find(
      (f) => f.path === "src/core/business/services/BusinessService.ts",
    );
    expect(facade?.text).toContain("BusinessQueries.getBusinessesList({");
  });

  it("getBusinessProfile morto removido: teto zero em src runtime", () => {
    // Onda 20 (lane B): getBusinessProfile era leitor morto de
    // business.queries (exportado + re-export/estatico na fachada, zero
    // consumidores medidos em src/tests/tools), com erro -> null
    // (mascarava outage) e sem filtro de papel/status sobre business_data
    // crua -- fonte paralela fora da view/fachada canonica. Removido da
    // query e da fachada; teto zero: o nome nao volta em nenhum arquivo
    // runtime de src (definicao, import, re-export, estatico ou chamada).
    // Nao confundir com getBusinessProfileExtension (vivo, profile
    // extension): a fronteira de palavra nao casa o sufixo Extension.
    for (const file of files) {
      expect(
        /\bgetBusinessProfile\b/.test(file.text),
        `${file.path} referencia getBusinessProfile removido; use a fachada/view canonica`,
      ).toBe(false);
    }
  });

  it("superficie de leitores restantes de business.queries congelada", () => {
    // Onda 19: inventario medido dos exports de business.queries.ts.
    // Leitor novo nao nasce aqui sem registro consciente neste baseline
    // (justificar por que nao e fonte tipada/fachada); remocoes (ex.:
    // legadas mortas da lane A) passam sem editar este teste.
    const queries = files.find(
      (f) => f.path === "src/core/business/services/business.queries.ts",
    );
    expect(queries).toBeDefined();
    const exported = new Set<string>();
    for (const m of queries!.text.matchAll(
      /^export (?:async function|function|class) (\w+)/gm,
    )) {
      exported.add(m[1]);
    }
    for (const m of queries!.text.matchAll(/^export \{([^}]+)\} from/gm)) {
      for (const part of m[1].split(",")) {
        const name = part.trim().split(/\s+as\s+/).pop()?.trim();
        if (name) exported.add(name);
      }
    }
    const allowed = new Set([
      "BusinessNotFoundError",
      // Onda 325A: tipo de erro (nao leitor) p/ ID malformado fail-closed.
      "BusinessInvalidIdError",
      // Onda 21 (pos-fusao): legadas getBusinesses/getRecentBusinesses
      // removidas (19A na pilha) e fora do inventario 19 -> 17, com
      // teto zero no teste acima; getBusinessProfile ja tinha saido na
      // onda 20 (20 -> 19). Restam 17 exports medidos.
      "getLaunchVisibleBusinessProfileIds",
      "getBusinessesList",
      "getBusinessById",
      "getBusinessDataIdByProfileId",
      "isBusinessCommunityLinkEligibleByDataId",
      "getBusinessBySlug",
      "checkSlugExists",
      "listCanonicalSlugsByPrefix",
      "getBusinessesByIds",
      "searchBusinessesByName",
      "toPublicProduct",
      "getProducts",
      "getProductsPage",
      "getServices",
      "getSimilarBusinesses",
      "getGallery",
    ]);
    for (const name of exported) {
      expect(
        allowed.has(name),
        `export novo em business.queries.ts fora do inventario SSOT: ${name}`,
      ).toBe(true);
    }
    // Importadores runtime diretos congelados: fora daqui, consumo e
    // pela fachada BusinessService (nenhum importador externo hoje).
    const directImporters = files
      .filter(
        (f) =>
          !f.path.endsWith("business.queries.ts") &&
          /from\s+["'][^"']*business\.queries["']/.test(f.text),
      )
      .map((f) => f.path)
      .sort();
    expect(directImporters).toEqual([
      "src/core/business/services/BusinessService.ts",
      "src/core/business/services/business.mutations.ts",
    ]);
  });

  it("mapper de produto legado removido: teto zero", () => {
    // Onda 22 (lane B): mapProductRecordToProduct/ProductRecord ficaram
    // orfaos apos o writer legado sair (item19 fundido C); a fonte unica
    // e businessCatalogService.mapProductRow + toPublicProduct. O teste
    // de regressao que afirmava o writer removido saiu junto. Nao pode
    // ressuscitar mapper/tipo paralelo de produto em src/.
    for (const name of ["mapProductRecordToProduct", "ProductRecord"]) {
      const hits = files
        .filter((f) => new RegExp(`\\b${name}\\b`).test(f.text))
        .map((f) => f.path);
      expect(hits, `${name} legado reapareceu (teto zero onda 22)`).toEqual([]);
    }
  });

  it("BusinessRepository legado removido: teto zero e sem tabela generica", () => {
    // Onda 24 (lane B): src/core/infrastructure/database/repositories/
    // BusinessRepository.ts (581 linhas, 25+ metodos) se declarava
    // "SSOT unica" de business_data, mas tinha zero consumidores em
    // src/tests/tools (so o re-export do barrel, tambem removido) e
    // escapava deste ratchet: lia/escrevia via .from(this.table) com
    // table = 'business_data', forma que o fromTable nao casa -- um
    // bypass invisivel de 6 sites + CRUD herdado do BaseRepository,
    // incluindo escritas (updateStatus/activate/suspend/contadores)
    // fora da autoridade de escrita vigente. Removido junto da entrada
    // na allowlist de tools/architecture/check-ssot-compliance.ts.
    // Teto zero: o nome nao volta em src runtime e nenhum repositorio
    // generico volta a apontar a tabela via propriedade.
    for (const file of files) {
      expect(
        /\bBusinessRepository\b/.test(file.text),
        `${file.path} referencia BusinessRepository removido; use a fachada BusinessService/fonte tipada`,
      ).toBe(false);
      expect(
        /\btable\s*=\s*['"]business_data['"]/.test(file.text),
        `${file.path} aponta business_data via tabela generica (bypass do ratchet); use a fachada/fonte tipada`,
      ).toBe(false);
      // Onda 25 (lane B): a forma acima nao casava historyTable =
      // 'business_data' (BusinessIdentityPolicy) -- \b antes de "table"
      // falha dentro de historyTable. Era a ultima atribuicao generica a
      // tabela protegida de Empresas em src/ (medido): metadado sem
      // consumidor apontando a tabela principal como "historico"
      // (business_slug_history removida do schema, adapter no-op).
      // Teto zero generalizado: nenhuma propriedade *Table* aponta
      // tabela protegida de Empresas; historico inexistente e null.
      expect(
        /\b\w*[Tt]able\w*\s*=\s*['"](business_data|business_gallery|business_products|business_services|public_business_search)['"]/.test(
          file.text,
        ),
        `${file.path} aponta tabela protegida de Empresas via propriedade generica *Table* (bypass do ratchet); use a fachada/fonte tipada ou null`,
      ).toBe(false);
      // Onda 26 (lane B): o teto *Table* ainda escapava por nome sem
      // "table" (const ALVO = 'business_data'; .from(ALVO)) e por
      // backtick. Medido na pilha: nenhuma atribuicao = '<tabela
      // protegida de Empresas>' existe em src/ runtime (qualquer nome)
      // -- teto zero generico. Comparacao (==/===/!=/>=) nao casa:
      // o = nao pode ser precedido de operador nem seguido de =.
      // Limite honesto: retorno de funcao (() => 'business_data') e
      // propriedade de objeto ({ alvo: 'business_data' }) seguem fora
      // do scan textual.
      expect(
        /(?<![=!<>+\-*/%&|^])=(?!=)\s*['"`](business_data|business_gallery|business_products|business_services|public_business_search)['"`]/.test(
          file.text,
        ),
        `${file.path} atribui tabela protegida de Empresas a variavel generica (bypass do ratchet); use a fachada/fonte tipada`,
      ).toBe(false);
    }
  });

  it("public_business_search: leitores da view congelados", () => {
    // Quem le a view publica. Leitor novo deve justificar por que nao usa
    // a fachada BusinessService / queries canonicas.
    // BusinessClaimService: a facade nao projeta is_claimable; quem pergunta
    // se a empresa tem responsavel e o mesmo dono do pedido para assumir.
    expectRatchet(countByFile(fromTable("public_business_search")), {
      "src/core/business/services/BusinessClaimService.ts": 1,
      "src/core/business/services/BusinessMapQueryService.ts": 1,
      "src/core/business/services/BusinessUrlService.ts": 3,
      "src/core/business/services/business.queries.ts": 4,
      "src/core/education/services/education.queries.ts": 1,
    });
  });
});
