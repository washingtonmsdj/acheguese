/**
 * Leitura do cardápio do motor de Gastronomia para a vitrine do portal.
 *
 * Ligação (onda 203): quando o módulo `gastronomy` sair de `paused` e o lugar
 * tiver vínculo verificado com a empresa do motor (`ENGINE_MENU_LINKS`), a
 * página do restaurante lê o catálogo público do motor e converte com
 * `engineToPlaceMenu`. Sem vínculo ou com o módulo pausado, nada é buscado e a
 * vitrine segue com `foodMenus.ts` (hoje vazio = só contato/WhatsApp).
 *
 * A query do motor entra por import dinâmico: o shell público não carrega
 * Supabase nem o motor enquanto não houver cardápio para ler.
 */
import { isProductModuleEnabled } from "@/shared/config/lifecycleRegistry";
import type { GastronomyBusiness } from "@/core/business/types/gastronomy";
import type { MenuWithCategories } from "@/core/business/types/gastronomyMenu";
import { engineToPlaceMenu } from "./gastronomyBridge";
import type { PlaceMenu } from "./foodMenus";
import { projectPlaceHours, type OpeningHours } from "./foodCatalog";

/**
 * Vínculo verificado lugar do portal (id do export) → empresa no motor
 * (`business_data.id`). Só entra aqui quem aderiu e foi conferido; inventar
 * vínculo mostraria cardápio de outra empresa.
 */
export const ENGINE_MENU_LINKS: Readonly<Record<number, string>> = {};

const PAYMENT_LABELS: Record<string, string> = {
  pix: "Pix",
  cash: "Dinheiro",
  card_on_delivery: "Cartão na entrega",
  payment_link: "Link de pagamento",
};

/**
 * Formas de pagamento do perfil do motor (`metadata.accepted_payment_methods`,
 * mesma chave do checkout) em rótulos da vitrine. Sem dado válido devolve []:
 * a vitrine não inventa forma de pagamento que o estabelecimento não informou.
 */
export function paymentsFromProfileMetadata(metadata: unknown): string[] {
  if (!metadata || typeof metadata !== "object") return [];
  const methods = (metadata as { accepted_payment_methods?: unknown }).accepted_payment_methods;
  if (!Array.isArray(methods)) return [];
  const labels: string[] = [];
  for (const method of methods) {
    if (typeof method !== "string") continue;
    const label = PAYMENT_LABELS[method.toLowerCase().trim()];
    if (label && !labels.includes(label)) labels.push(label);
  }
  return labels;
}

export type EngineCatalog = {
  business: GastronomyBusiness | null;
  menu: MenuWithCategories | null;
};

export type EngineMenuDeps = {
  enabled?: () => boolean;
  links?: Readonly<Record<number, string>>;
  loadCatalog?: (businessId: string) => Promise<EngineCatalog>;
};

async function loadCatalogFromEngine(businessId: string): Promise<EngineCatalog> {
  const { getPublicMenuCatalog } = await import("@/core/business/services/menu.queries");
  return getPublicMenuCatalog(businessId);
}

/**
 * Porta única de leitura do motor via vínculo verificado: módulo pausado ou
 * sem vínculo ⇒ nada é buscado; falha de leitura ⇒ null. A identidade é
 * conferida porque `getGastronomyBusiness` resolve slug antes de id: um
 * catálogo cuja empresa não é a do vínculo (`business_data_id`) é descartado
 * inteiro — cardápio/horário de outra empresa nunca entra na vitrine.
 */
async function loadEngineCatalog(
  placeId: number,
  deps: EngineMenuDeps,
): Promise<EngineCatalog | null> {
  const enabled = deps.enabled ?? (() => isProductModuleEnabled("gastronomy"));
  if (!enabled()) return null;
  const businessId = (deps.links ?? ENGINE_MENU_LINKS)[placeId];
  if (!businessId) return null;
  try {
    const catalog = await (deps.loadCatalog ?? loadCatalogFromEngine)(businessId);
    if (!catalog.business || catalog.business.business_data_id !== businessId) return null;
    return catalog;
  } catch {
    return null;
  }
}

/**
 * Cardápio do motor para um lugar do portal, ou null quando não há o que ler
 * (módulo pausado, sem vínculo, sem perfil ativo, sem itens publicados).
 * Falha de leitura também devolve null: a página continua com contato.
 */
export async function loadEngineMenu(
  placeId: number,
  deps: EngineMenuDeps = {},
): Promise<PlaceMenu | null> {
  const catalog = await loadEngineCatalog(placeId, deps);
  if (!catalog?.business || !catalog.menu) return null;
  const profile = catalog.business.gastronomy_profile;
  const placeMenu = engineToPlaceMenu(
    { menu: catalog.menu, operation: profile },
    paymentsFromProfileMetadata(profile.metadata),
  );
  return placeMenu.sections.some((s) => s.items.length > 0) ? placeMenu : null;
}

/**
 * Horário do motor projetado para o shape da vitrine (`place.hours`), a
 * partir do `horario_funcionamento` que o catálogo já carrega (JSON sombra
 * `opening_hours || business_hours`, projeção das tabelas SSOT gravada pelo
 * broker). A projeção é a mesma do snapshot do território
 * (`projectPlaceHours`, ondas 16–18): dia `closed`/inválido omitido, shape
 * fora do canônico descartado fail-closed, nada válido ⇒ `undefined`
 * ("sem-horario", nunca aberto/fechado inventado). Exceções, fechamento
 * temporário e fuso do negócio NÃO vêm neste campo (D2 pós-#660).
 */
export function hoursFromEngineCatalog(
  catalog: EngineCatalog | null,
): OpeningHours | undefined {
  return projectPlaceHours(catalog?.business?.horario_funcionamento);
}

/**
 * Produtor runtime de horário via `ENGINE_MENU_LINKS` (desenho onda 19):
 * mesma porta/vínculo do cardápio, mas o horário não exige cardápio
 * publicado — empresa vinculada sem itens ainda informa o horário.
 * NÃO ligado à UI: acender (detalhe runtime × snapshot do gerador na
 * lista/filtro) é decisão do dono (C14.5.2/C17.4.2); com
 * `ENGINE_MENU_LINKS = {}` e o módulo pausado, nada é buscado.
 */
export async function loadEngineHours(
  placeId: number,
  deps: EngineMenuDeps = {},
): Promise<OpeningHours | undefined> {
  return hoursFromEngineCatalog(await loadEngineCatalog(placeId, deps));
}
