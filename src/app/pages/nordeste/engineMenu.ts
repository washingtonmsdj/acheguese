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
import { isProductModuleEnabled } from "@/app/config/lifecycleRegistry";
import type { GastronomyBusiness } from "@/core/business/types/gastronomy";
import type { MenuWithCategories } from "@/core/business/types/gastronomyMenu";
import { engineToPlaceMenu } from "./gastronomyBridge";
import type { PlaceMenu } from "./foodMenus";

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
 * Cardápio do motor para um lugar do portal, ou null quando não há o que ler
 * (módulo pausado, sem vínculo, sem perfil ativo, sem itens publicados).
 * Falha de leitura também devolve null: a página continua com contato.
 */
export async function loadEngineMenu(
  placeId: number,
  deps: EngineMenuDeps = {},
): Promise<PlaceMenu | null> {
  const enabled = deps.enabled ?? (() => isProductModuleEnabled("gastronomy"));
  if (!enabled()) return null;
  const businessId = (deps.links ?? ENGINE_MENU_LINKS)[placeId];
  if (!businessId) return null;
  try {
    const { business, menu } = await (deps.loadCatalog ?? loadCatalogFromEngine)(businessId);
    if (!business || !menu) return null;
    const profile = business.gastronomy_profile;
    const placeMenu = engineToPlaceMenu(
      { menu, operation: profile },
      paymentsFromProfileMetadata(profile.metadata),
    );
    return placeMenu.sections.some((s) => s.items.length > 0) ? placeMenu : null;
  } catch {
    return null;
  }
}
