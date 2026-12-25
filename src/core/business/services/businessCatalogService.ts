import { supabase } from "@/integrations/supabase";
import { isValidCatalogPrice } from "@/core/business/utils/catalogPrice";

export type CatalogKind = "product" | "service";
export interface BusinessCatalogItem {
  id: string;
  kind: CatalogKind;
  name: string;
  description: string;
  price: number | null;
  active: boolean;
  category: string;
  image: string | null;
  /** Minutos; so servicos tem duracao (business_services.duration). */
  duration: number | null;
  /** Campos so de produto (business_products); servico = null/false. */
  promotionalPrice: number | null;
  stock: number | null;
  featured: boolean;
  promotion: boolean;
  createdAt: string;
  /**
   * Estado de vitrine pública do produto (destaque/promoção/preço
   * promocional gravados): somente leitura no gestor, que não edita
   * esses campos — mas precisa enxergá-los para a lista e a prévia não
   * divergirem do que o visitante vê. Serviço não tem vitrine: sempre
   * `false`/`null`.
   */
}
export type CatalogInput = Omit<
  BusinessCatalogItem,
  | "id"
  | "createdAt"
  | "duration"
  | "promotionalPrice"
  | "stock"
  | "featured"
  | "promotion"
>;

/** Limites dos campos do catálogo — SSOT do gestor e desta escrita. */
export const CATALOG_FIELD_LIMITS = {
  name: 120,
  description: 500,
  category: 80,
} as const;

function assertCatalogKind(kind: unknown): asserts kind is CatalogKind {
  if (kind !== "product" && kind !== "service") {
    throw new Error("Informe um tipo de item válido: produto ou serviço.");
  }
}

/**
 * Teto das colunas de preço do catálogo (`business_products.preco` e
 * `business_services.price`, ambas DECIMAL(10,2)): acima disso o banco
 * rejeita com overflow numérico — validar antes, com mensagem acionável.
 */
export const CATALOG_PRICE_MAX = 99_999_999.99;

const CATALOG_PAGE_SIZE = 1000;

function requireBusinessId(businessId: string): string {
  const normalized = businessId?.trim();
  if (!normalized) throw new Error("Informe a empresa do catálogo.");
  return normalized;
}

// Leitura exaustiva (onda 19): sem .range(), o PostgREST corta em 1000
// linhas e itens alem da janela somem em silencio — o dono nao ve, nao
// edita e nao remove o que existe. A paginacao mora nos leitores unicos
// abaixo (gestao e publica consomem os mesmos), com desempate por id para
// nao pular nem repetir linha entre paginas; erro em qualquer pagina
// rejeita, nunca devolve catalogo parcial como completo.
async function listAllRows<Row>(
  buildPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: Row[] | null; error: unknown }>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += CATALOG_PAGE_SIZE) {
    const { data, error } = await buildPage(
      from,
      from + CATALOG_PAGE_SIZE - 1,
    );
    if (error) throw error;
    // Sem erro mas sem lista não é catálogo vazio nem parcial: é leitura
    // que não provou nada (fail-closed, onda 318A).
    if (!Array.isArray(data)) {
      throw new Error("Não foi possível carregar o catálogo. Tente novamente.");
    }
    const page = data;
    rows.push(...page);
    if (page.length < CATALOG_PAGE_SIZE) return rows;
  }
}

/**
 * Leituras tipadas unicas do catalogo (SSOT).
 * Identidade: business_products.profile_id e business_services.business_id
 * referenciam profiles.id — o parametro e o profile_id da empresa, nao
 * business_data.id. Gestao (list) e leituras publicas
 * (business.queries.getServices/getProducts/getProductsPage) consomem
 * estes mesmos leitores/mappers; nao duplicar query nem remapear colunas
 * (is_active, duration, destaque, promocao) na UI.
 * Erro propaga; itens inativos sao preservados em listProducts/list
 * (quem exibe decide) — listProductsPage e a vitrine publica e filtra
 * ativo na query, como o legado fazia.
 */
type BusinessProductRow = {
  id: string;
  nome: string;
  descricao: string | null;
  preco: number | null;
  preco_promocional: number | null;
  imagem: string | null;
  categoria: string | null;
  estoque: number | null;
  ativo: boolean;
  destaque: boolean;
  promocao: boolean;
  created_at: string;
};

/** Unico mapper linha business_products -> item tipado (gestao e publica). */
export function mapProductRow(item: BusinessProductRow): BusinessCatalogItem {
  return {
    id: item.id,
    kind: "product",
    name: item.nome,
    description: item.descricao ?? "",
    // Preço inválido gravado (negativo/NaN) não é preço provado: null,
    // nunca 0 inventado; zero real continua zero (onda 322A).
    price:
      typeof item.preco === "number" &&
      Number.isFinite(item.preco) &&
      item.preco >= 0
        ? item.preco
        : null,
    active: item.ativo === true,
    category: item.categoria ?? "",
    image: item.imagem,
    duration: null,
    promotionalPrice:
      typeof item.preco_promocional === "number" &&
      Number.isFinite(item.preco_promocional) &&
      item.preco_promocional >= 0
        ? item.preco_promocional
        : null,
    stock: item.estoque,
    featured: item.destaque === true,
    promotion: item.promocao === true,
    createdAt: item.created_at,
  };
}

async function listProducts(
  profileId: string,
): Promise<BusinessCatalogItem[]> {
  const ownerProfileId = requireBusinessId(profileId);
  const rows = await listAllRows<BusinessProductRow>((from, to) =>
    supabase
      .from("business_products")
      .select("*")
      .eq("profile_id", ownerProfileId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to),
  );
  return rows.map(mapProductRow);
}

/**
 * Vitrine publica paginada: so ativos, destaque > categoria > nome
 * (ordem e filtro do legado getProductsPage, agora na fonte unica).
 * Validacao de pagina/tamanho fica no caller publico (validators).
 */
async function listProductsPage(
  profileId: string,
  page: number,
  pageSize: number,
): Promise<BusinessCatalogItem[]> {
  const from = page * pageSize;
  const to = from + pageSize - 1;
  const { data, error } = await supabase
    .from("business_products")
    .select("*")
    .eq("profile_id", profileId)
    .eq("ativo", true)
    .order("destaque", { ascending: false })
    .order("categoria", { ascending: true })
    .order("nome", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to);
  if (error) throw error;
  if (!Array.isArray(data)) {
    throw new Error("Não foi possível carregar o catálogo. Tente novamente.");
  }
  return data.map(mapProductRow);
}

type BusinessServiceRow = {
  id: string;
  name: string;
  description: string | null;
  price: number | null;
  is_active: boolean;
  duration: number | null;
  created_at: string;
};

async function listServices(
  profileId: string,
): Promise<BusinessCatalogItem[]> {
  const ownerProfileId = requireBusinessId(profileId);
  const rows = await listAllRows<BusinessServiceRow>((from, to) =>
    supabase
      .from("business_services")
      .select("*")
      .eq("business_id", ownerProfileId)
      .order("name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  return rows.map(
    (item): BusinessCatalogItem => ({
      id: item.id,
      kind: "service",
      name: item.name,
      description: item.description ?? "",
      price: item.price,
      active: item.is_active === true,
      category: "",
      image: null,
      duration: item.duration,
      promotionalPrice: null,
      stock: null,
      featured: false,
      promotion: false,
      createdAt: item.created_at,
    }),
  );
}

async function list(businessId: string): Promise<BusinessCatalogItem[]> {
  const ownerProfileId = requireBusinessId(businessId);
  const [products, services] = await Promise.all([
    listProducts(ownerProfileId),
    listServices(ownerProfileId),
  ]);
  return [...products, ...services];
}

export interface CatalogSaveResult {
  id: string;
  kind: CatalogKind;
}

async function save(
  businessId: string,
  input: CatalogInput,
  id?: string,
): Promise<CatalogSaveResult> {
  const ownerProfileId = requireBusinessId(businessId);
  // Vocabulario exato: kind fora de product/service nao pode cair no ramo
  // else e virar servico em silencio (caller programatico/legado).
  if (input.kind !== "product" && input.kind !== "service") {
    throw new Error("Informe um tipo de item válido: produto ou serviço.");
  }
  if (!input.name.trim()) throw new Error("Informe o nome do item.");
  // Contrato broker (onda 16): campo sem coluna nao e aceito-e-ignorado.
  // business_services nao tem categoria/imagem; a UI ja esconde os campos
  // para servico, entao isto so barra caller programatico que perderia dado.
  if (input.name.trim().length > CATALOG_FIELD_LIMITS.name) {
    throw new Error(`O nome deve ter no máximo ${CATALOG_FIELD_LIMITS.name} caracteres.`);
  }
  if (input.description.trim().length > CATALOG_FIELD_LIMITS.description) {
    throw new Error(`A descrição deve ter no máximo ${CATALOG_FIELD_LIMITS.description} caracteres.`);
  }
  if (input.category.trim().length > CATALOG_FIELD_LIMITS.category) {
    throw new Error(`A categoria deve ter no máximo ${CATALOG_FIELD_LIMITS.category} caracteres.`);
  }
  if (
    input.kind === "service" &&
    (input.category.trim() || input.image?.trim())
  ) {
    throw new Error("Serviço não aceita categoria nem foto; remova esses campos.");
  }
  // Dinheiro fail-closed (onda 27): >2 casas arredondaria em silencio no
  // DECIMAL(10,2) e acima do teto estouraria com erro cru do banco.
  if (input.price !== null && input.price > CATALOG_PRICE_MAX) {
    throw new Error(
      "O preço máximo do catálogo é R$ 99.999.999,99. Confira o valor digitado.",
    );
  }
  if (input.price !== null && !isValidCatalogPrice(input.price)) {
    throw new Error("Informe um preço válido ou deixe o campo vazio.");
  }
  if (input.kind === "product") {
    // "todas" é o sentinela do filtro do catálogo público (chip "Todas" =
    // sem filtro): categoria com esse nome, em qualquer caixa, gera chip
    // duplicado e nunca pode ser selecionada pelo visitante.
    if (input.category.trim().toLocaleLowerCase("pt-BR") === "todas") {
      throw new Error(
        'A categoria "Todas" é reservada para o filtro do catálogo. Escolha outro nome para a categoria.',
      );
    }
    const values = {
      nome: input.name.trim(),
      descricao: input.description.trim() || null,
      preco: input.price,
      ativo: input.active,
      categoria: input.category.trim() || null,
      imagem: input.image?.trim() || null,
    };
    const query = id
      ? supabase
          .from("business_products")
          .update(values)
          .eq("profile_id", ownerProfileId)
          .eq("id", id)
      : supabase
          .from("business_products")
          .insert({ ...values, profile_id: ownerProfileId });
    const { data, error } = await query.select("id").single();
    if (error) throw error;
    if (!data) throw new Error("Não foi possível salvar o produto.");
    return { id: data.id, kind: "product" };
  } else {
    const values = {
      name: input.name.trim(),
      description: input.description.trim() || null,
      price: input.price,
      is_active: input.active,
    };
    const query = id
      ? supabase
          .from("business_services")
          .update(values)
          .eq("business_id", ownerProfileId)
          .eq("id", id)
      : supabase
          .from("business_services")
          .insert({ ...values, business_id: ownerProfileId });
    const { data, error } = await query.select("id").single();
    if (error) throw error;
    if (!data) throw new Error("Não foi possível salvar o serviço.");
    return { id: data.id, kind: "service" };
  }
}

async function remove(businessId: string, item: BusinessCatalogItem) {
  const ownerProfileId = requireBusinessId(businessId);
  if (item.kind !== "product" && item.kind !== "service") {
    throw new Error("Informe um tipo de item válido: produto ou serviço.");
  }
  const query =
    item.kind === "product"
      ? supabase
          .from("business_products")
          .delete()
          .eq("profile_id", ownerProfileId)
          .eq("id", item.id)
      : supabase
          .from("business_services")
          .delete()
          .eq("business_id", ownerProfileId)
          .eq("id", item.id);
  const { data, error } = await query.select("id").single();
  if (error) throw error;
  if (!data) throw new Error("Não foi possível remover o item.");
}

export const businessCatalogService = {
  list,
  listProducts,
  listProductsPage,
  listServices,
  save,
  remove,
};
