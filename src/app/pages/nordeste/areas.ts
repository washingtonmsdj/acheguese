import { ACTIVE_TERRITORY_ID, territoryPath } from "./territoryRegistry";

/**
 * URLs oficiais do portal do Complexo (única fonte; nenhum componente escreve caminho literal).
 *
 *   /                      início do portal
 *   /<área>                uma página por área (ver AREAS)
 *   /gastronomia/<slug>    página de um estabelecimento
 *
 * LEGACY_NORDESTE_BASE é o prefixo da fase de teste; só o redirecionamento o usa.
 */
export const NORDESTE_HOME = "/";
export const NORDESTE_BASE = "";
export const LEGACY_NORDESTE_BASE = "/home-nordeste";

export const AREAS = [
  { slug: "servicos", label: "Serviços", title: "Serviços do bairro", lead: "Saúde, segurança, escolas, assistência social e transporte do Complexo, com telefones de emergência." },
  { slug: "comercio", label: "Comércio", title: "Comércio local", lead: "Empresas do Complexo com dados verificados. Busque pelo nome, pelo bairro ou pelo que você precisa." },
  { slug: "gastronomia", label: "Gastronomia", title: "Onde comer", lead: "Pizzarias, lanchonetes, acarajé, açaí, cafés e restaurantes do Complexo. Peça direto, sem intermediário." },
  { slug: "agenda", label: "Agenda", title: "Agenda do bairro", lead: "Eventos com data confirmada no Complexo. Confira horário e local com a organização antes de ir." },
  { slug: "cultura", label: "Cultura", title: "Cultura e história", lead: "O Circuito Mestre Bimba e os marcos que formaram o Complexo, cada um com a sua fonte." },
  { slug: "populacao", label: "População", title: "Quem vive aqui", lead: "A população de cada bairro do Complexo segundo o Censo 2022." },
  { slug: "oportunidades", label: "Oportunidades", title: "Oportunidades", lead: "Cursos e programas gratuitos do território com inscrições ou atividades abertas." },
] as const;

export type AreaSlug = (typeof AREAS)[number]["slug"];
export type AreaMeta = (typeof AREAS)[number];

/**
 * Assunto da identidade que dá cor a cada área. As cores ficam num lugar só:
 * `core/community-feed/styles/communityIdentity.css` ([data-subject]).
 */
export const AREA_SUBJECT: Record<AreaSlug, string> = {
  comercio: "pergunta",
  gastronomia: "alerta",
  servicos: "recomendacao",
  agenda: "evento",
  cultura: "favor",
  oportunidades: "desapego",
  populacao: "achados",
};

export function isAreaSlug(value: string | undefined): value is AreaSlug {
  return AREAS.some((a) => a.slug === value);
}

export function getArea(slug: AreaSlug): AreaMeta {
  return AREAS.find((a) => a.slug === slug) ?? AREAS[0];
}

/**
 * Caminho de uma área. Sem `territoryId` (ou com o território ativo) usa o alias da raiz
 * (`/<área>`); outros territórios usam a URL canônica `/<estado>/<cidade>/<slug>/<área>`.
 */
export function areaPath(
  slug: AreaSlug,
  params?: Record<string, string | undefined>,
  territoryId: string = ACTIVE_TERRITORY_ID,
): string {
  const qs = new URLSearchParams();
  Object.entries(params ?? {}).forEach(([k, v]) => {
    if (v) qs.set(k, v);
  });
  const q = qs.toString();
  const base = territoryId === ACTIVE_TERRITORY_ID ? NORDESTE_BASE : territoryPath(territoryId);
  return `${base}/${slug}${q ? `?${q}` : ""}`;
}
