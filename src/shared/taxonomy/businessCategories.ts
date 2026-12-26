/**
 * SSOT de categorias de empresas.
 *
 * Regras:
 * - categoria é o agrupador canônico usado por banco, schema, rotas e filtros;
 * - subcategoria/segmento detalha o nicho sem criar novas categorias soltas;
 * - UI deve importar daqui em vez de declarar listas locais.
 */

import { getRequiredRecordValue } from "@/shared/utils/recordLookup";

export const BUSINESS_CATEGORIES = [
  "restaurante",
  "mercado",
  "farmacia",
  "saude",
  "educacao",
  "servicos",
  "lazer",
  "outros",
] as const;

export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number];

export const BUSINESS_CATEGORY_LABELS: Record<BusinessCategory, string> = {
  restaurante: "Gastronomia",
  mercado: "Mercados",
  farmacia: "Farmácias",
  saude: "Saúde",
  educacao: "Educação",
  servicos: "Serviços",
  lazer: "Lazer",
  outros: "Outros",
} as const;

export const BUSINESS_SUBCATEGORIES: Record<BusinessCategory, readonly string[]> = {
  restaurante: [
    "Restaurante",
    "Lanchonete",
    "Pizzaria",
    "Hamburgueria",
    "Padaria",
    "Cafeteria",
    "Sorveteria",
    "Confeitaria",
    "Marmitaria",
    "Bar",
    "Comida regional",
    "Acarajé",
    "Açaí",
    "Churrascaria",
    "Comida japonesa",
    "Delivery de comida",
  ],
  mercado: [
    "Supermercado",
    "Mercadinho",
    "Mercearia",
    "Hortifruti",
    "Açougue",
    "Peixaria",
    "Atacado",
    "Bebidas",
    "Água e gás",
    "Produtos naturais",
  ],
  farmacia: [
    "Drogaria",
    "Farmácia de manipulação",
    "Farmácia popular",
    "Cosméticos",
    "Produtos hospitalares",
    "Farmácia veterinária",
  ],
  saude: [
    "Clínica médica",
    "Consultório",
    "Odontologia",
    "Fisioterapia",
    "Psicologia",
    "Nutrição",
    "Laboratório",
    "Exames",
    "Estética",
    "Oftalmologia",
    "Ótica",
    "Clínica veterinária",
  ],
  educacao: [
    "Escola",
    "Creche",
    "Curso livre",
    "Reforço escolar",
    "Faculdade",
    "Ensino técnico",
    "Idiomas",
    "Música",
    "Esporte",
    "Preparatório",
  ],
  servicos: [
    "Assistência técnica",
    "Oficina mecânica",
    "Lava jato",
    "Autopeças",
    "Eletricista",
    "Encanador",
    "Pintor",
    "Chaveiro",
    "Limpeza",
    "Jardinagem",
    "Marcenaria",
    "Serralheria",
    "Beleza e estética",
    "Casa lotérica",
    "Associação",
    "Pet shop",
  ],
  lazer: [
    "Academia",
    "Pilates",
    "Yoga",
    "Dança",
    "Artes marciais",
    "Parque",
    "Entretenimento",
    "Turismo",
    "Eventos",
  ],
  outros: [
    "Loja",
    "Loja de variedades",
    "Centro comercial",
    "Materiais de construção",
    "Iluminação",
    "Vestuário",
    "Moda infantil",
    "Calçados",
    "Eletrônicos",
    "Móveis",
    "Decoração",
    "Papelaria",
    "Livraria",
    "Presentes",
    "Perfumaria e cosméticos",
    "Outro segmento",
  ],
} as const;

export const BUSINESS_CATEGORY_OPTIONS = BUSINESS_CATEGORIES.map((category) => ({
  value: category,
  label: getRequiredRecordValue(BUSINESS_CATEGORY_LABELS, category, BUSINESS_CATEGORY_LABELS.outros),
}));

export function isBusinessCategory(category: unknown): category is BusinessCategory {
  return typeof category === "string" && BUSINESS_CATEGORIES.includes(category as BusinessCategory);
}

function normalizeCategoryText(category: string): string {
  return category
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s_]+/g, "-");
}

function aliasBusinessCategory(normalized: string): BusinessCategory | undefined {
  switch (normalized) {
    case "alimentacao":
    case "gastronomia":
    case "restaurantes":
    case "restaurante":
    case "lanchonete":
    case "padaria":
    case "pizzaria":
      return "restaurante";
    case "varejo":
    case "mercados":
    case "mercado":
    case "supermercado":
      return "mercado";
    case "farmacias":
    case "farmacia":
    case "drogaria":
      return "farmacia";
    case "saude":
    case "clinica":
    case "clinicas":
      return "saude";
    case "educacao":
    case "escola":
    case "escolas":
    case "curso":
    case "cursos":
      return "educacao";
    case "beleza":
    case "beleza-e-estetica":
    case "construcao":
    case "tecnologia":
    case "servicos":
    case "servico":
      return "servicos";
    case "lazer":
    case "academia":
    case "turismo":
      return "lazer";
    default:
      return undefined;
  }
}

const SUBCATEGORY_PARENT = new Map<string, BusinessCategory>(
  BUSINESS_CATEGORIES.flatMap((category) =>
    BUSINESS_SUBCATEGORIES[category].map(
      (subcategory) =>
        [normalizeCategoryText(subcategory), category] as const,
    ),
  ),
);

/**
 * Resolve texto livre (ex.: categoria vinda do provider de IA) para o id
 * canonico, ou undefined quando nao ha correspondencia conhecida.
 * Diferente de normalizeBusinessCategoryId, nunca inventa "outros":
 * quem filtra por categoria nao pode transformar termo desconhecido
 * num eq impossivel nem num filtro que o usuario nao pediu.
 */
export function resolveBusinessCategoryId(
  category: unknown,
): BusinessCategory | undefined {
  if (isBusinessCategory(category)) return category;
  if (typeof category !== "string") return undefined;
  const normalized = normalizeCategoryText(category);
  if (!normalized) return undefined;
  return aliasBusinessCategory(normalized) ?? SUBCATEGORY_PARENT.get(normalized);
}

export function normalizeBusinessCategoryId(category: unknown): BusinessCategory {
  if (isBusinessCategory(category)) {
    return category;
  }

  if (typeof category !== "string") {
    return "outros";
  }

  return aliasBusinessCategory(normalizeCategoryText(category)) ?? "outros";
}

export function getBusinessCategoryLabel(category: BusinessCategory | string): string {
  return getRequiredRecordValue(
    BUSINESS_CATEGORY_LABELS,
    normalizeBusinessCategoryId(category),
    BUSINESS_CATEGORY_LABELS.outros,
  );
}

export function getBusinessSubcategories(category: BusinessCategory | string): readonly string[] {
  return getRequiredRecordValue(
    BUSINESS_SUBCATEGORIES,
    normalizeBusinessCategoryId(category),
    BUSINESS_SUBCATEGORIES.outros,
  );
}

export function hasBusinessSubcategories(category: BusinessCategory | string): boolean {
  return getBusinessSubcategories(category).length > 0;
}

export function getBusinessSubcategoryOptions(category: BusinessCategory | string): Array<{ value: string; label: string }> {
  return getBusinessSubcategories(category).map((subcategory) => ({
    value: subcategory,
    label: subcategory,
  }));
}

export function isBusinessSubcategory(category: BusinessCategory | string, subcategory: string): boolean {
  return getBusinessSubcategories(category).includes(subcategory);
}

function foldCategoryText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

/**
 * Rótulo público de categoria/subcategoria (listagem e detalhe).
 *
 * O banco grava o id (`saude`, `farmacia`); exibir o id cru vaza termo
 * interno sem acento. Subcategoria só é afirmada se for canônica da
 * categoria declarada (variante sem acento/caixa volta à grafia do
 * catálogo); subcategoria de outra categoria ou desconhecida cai para o
 * rótulo da categoria, e categoria ausente é ausência declarada.
 */
export function resolvePublicBusinessCategoryLabel(
  category: string | null | undefined,
  subcategory?: string | null,
): string {
  const declaredCategory = category?.trim() ? category : null;
  const foldedSubcategory = subcategory?.trim() ? foldCategoryText(subcategory) : null;

  if (foldedSubcategory) {
    const scopes = declaredCategory
      ? [getBusinessSubcategories(declaredCategory)]
      : BUSINESS_CATEGORIES.map((id) => BUSINESS_SUBCATEGORIES[id]);
    const matches = scopes.flatMap((scope) =>
      scope.filter((candidate) => foldCategoryText(candidate) === foldedSubcategory),
    );
    const [onlyMatch] = matches;
    if (onlyMatch && matches.length === 1) {
      return onlyMatch;
    }
  }

  if (!declaredCategory) {
    return "Categoria não informada";
  }

  return getBusinessCategoryLabel(declaredCategory);
}
