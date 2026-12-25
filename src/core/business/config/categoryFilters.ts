/**
 * Category Filter Configuration — Niche-Specific Filters
 *
 * Each business category has unique filtering needs.
 * This config defines which filters, sort options, and display
 * features are relevant per niche.
 *
 * SSOT for category-specific UX configuration.
 */

import {
  Clock, Truck, CreditCard, Star, Utensils, Stethoscope, GraduationCap,
  Wrench, ShoppingBag, Heart, Dumbbell, Store, Wifi, Baby, Dog,
  Accessibility, Globe, CalendarCheck, DollarSign, MapPin, Flame,
  BadgeCheck, Phone, Layers,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { BusinessCategory } from "@/core/business/types/Business";

// ── Filter Option ────────────────────────────────────────────────────
export interface FilterOption {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Filter logic key — mapped in the page component */
  filterKey: string;
}

// ── Sort Option ──────────────────────────────────────────────────────
export interface SortOption {
  id: string;
  label: string;
}

// ── Category Config ──────────────────────────────────────────────────
export interface CategoryConfig {
  slug: string;
  label: string;
  labelPlural: string;
  description: string;
  icon: LucideIcon;
  filters: FilterOption[];
  sortOptions: SortOption[];
  /** Show "open now" / "closed" status prominently */
  showOpenStatus: boolean;
  /** Show delivery badge */
  showDeliveryBadge: boolean;
}

// ── Common filters (shared across niches) ────────────────────────────
const COMMON_FILTERS: FilterOption[] = [
  { id: "open_now", label: "Aberto agora", icon: Clock, filterKey: "openNow" },
  { id: "verified", label: "Verificados", icon: BadgeCheck, filterKey: "verified" },
];

const COMMON_SORTS: SortOption[] = [
  { id: "rating", label: "Melhor avaliação" },
  { id: "recent", label: "Mais recentes" },
  { id: "name_az", label: "A-Z" },
];

// ── Per-niche configs ────────────────────────────────────────────────

const RESTAURANTE_CONFIG: CategoryConfig = {
  slug: "restaurante",
  label: "Restaurante",
  labelPlural: "Restaurantes",
  description: "Onde comer e pedir comida da sua região.",
  icon: Utensils,
  showOpenStatus: true,
  showDeliveryBadge: true,
  filters: [
    ...COMMON_FILTERS,
    { id: "delivery", label: "Entrega", icon: Truck, filterKey: "delivery" },
    { id: "accepts_card", label: "Aceita cartão", icon: CreditCard, filterKey: "acceptsCard" },
    { id: "accepts_pix", label: "Aceita PIX", icon: DollarSign, filterKey: "acceptsPix" },
    { id: "wifi", label: "Wi-Fi", icon: Wifi, filterKey: "wifi" },
  ],
  sortOptions: [
    ...COMMON_SORTS,
    { id: "reviews", label: "Mais avaliados" },
  ],
};

const MERCADO_CONFIG: CategoryConfig = {
  slug: "mercado",
  label: "Mercado",
  labelPlural: "Mercados",
  description: "Mercados, mercearias e minimercados da sua região. As compras do dia a dia.",
  icon: ShoppingBag,
  showOpenStatus: true,
  showDeliveryBadge: true,
  filters: [
    ...COMMON_FILTERS,
    { id: "delivery", label: "Entrega", icon: Truck, filterKey: "delivery" },
    { id: "accepts_card", label: "Aceita cartão", icon: CreditCard, filterKey: "acceptsCard" },
  ],
  sortOptions: COMMON_SORTS,
};

const FARMACIA_CONFIG: CategoryConfig = {
  slug: "farmacia",
  label: "Farmácia",
  labelPlural: "Farmácias",
  description: "Farmácias e drogarias da sua região. Remédio e higiene sem ir longe.",
  icon: Heart,
  showOpenStatus: true,
  showDeliveryBadge: true,
  filters: [
    ...COMMON_FILTERS,
    { id: "delivery", label: "Entrega", icon: Truck, filterKey: "delivery" },
  ],
  sortOptions: COMMON_SORTS,
};

const SAUDE_CONFIG: CategoryConfig = {
  slug: "saude",
  label: "Saúde",
  labelPlural: "Saúde",
  description: "Clínicas, consultórios e profissionais de saúde. Cuide-se com quem está perto.",
  icon: Stethoscope,
  showOpenStatus: true,
  showDeliveryBadge: false,
  filters: [
    ...COMMON_FILTERS,
    { id: "accessibility", label: "Acessibilidade", icon: Accessibility, filterKey: "accessibility" },
    { id: "online", label: "Atendimento online", icon: Globe, filterKey: "online" },
  ],
  sortOptions: COMMON_SORTS,
};

const EDUCACAO_CONFIG: CategoryConfig = {
  slug: "educacao",
  label: "Educação",
  labelPlural: "Educação",
  description: "Escolas, cursos, reforço escolar e centros de ensino da sua região.",
  icon: GraduationCap,
  showOpenStatus: false,
  showDeliveryBadge: false,
  filters: [
    ...COMMON_FILTERS,
    { id: "online", label: "Online / EAD", icon: Globe, filterKey: "online" },
  ],
  sortOptions: COMMON_SORTS,
};

const SERVICOS_CONFIG: CategoryConfig = {
  slug: "servicos",
  label: "Serviços",
  labelPlural: "Serviços",
  description: "Oficinas, assistências técnicas, encanadores, eletricistas e muito mais.",
  icon: Wrench,
  showOpenStatus: true,
  showDeliveryBadge: false,
  filters: [
    ...COMMON_FILTERS,
    { id: "delivery", label: "Atende a domicílio", icon: Truck, filterKey: "delivery" },
    { id: "accepts_card", label: "Aceita cartão", icon: CreditCard, filterKey: "acceptsCard" },
  ],
  sortOptions: COMMON_SORTS,
};

const LAZER_CONFIG: CategoryConfig = {
  slug: "lazer",
  label: "Lazer",
  labelPlural: "Lazer",
  description: "Academias, parques, esportes e entretenimento. Divirta-se perto de casa.",
  icon: Dumbbell,
  showOpenStatus: true,
  showDeliveryBadge: false,
  filters: [
    ...COMMON_FILTERS,
    { id: "accessibility", label: "Acessibilidade", icon: Accessibility, filterKey: "accessibility" },
  ],
  sortOptions: COMMON_SORTS,
};

const OUTROS_CONFIG: CategoryConfig = {
  slug: "outros",
  label: "Outros",
  labelPlural: "Outros",
  description: "Outros estabelecimentos e negócios da sua região.",
  icon: Store,
  showOpenStatus: true,
  showDeliveryBadge: false,
  filters: COMMON_FILTERS,
  sortOptions: COMMON_SORTS,
};

// ── Registry ─────────────────────────────────────────────────────────

export const CATEGORY_CONFIGS: Record<string, CategoryConfig> = {
  restaurante: RESTAURANTE_CONFIG,
  mercado: MERCADO_CONFIG,
  farmacia: FARMACIA_CONFIG,
  saude: SAUDE_CONFIG,
  educacao: EDUCACAO_CONFIG,
  servicos: SERVICOS_CONFIG,
  lazer: LAZER_CONFIG,
  outros: OUTROS_CONFIG,
};

function resolveCategorySlug(slug: string): string {
  switch (slug) {
    case "restaurantes":
      return "restaurante";
    case "mercados":
      return "mercado";
    case "farmacias":
      return "farmacia";
    case "saude":
      return "saude";
    case "educacao":
      return "educacao";
    case "servicos":
      return "servicos";
    case "lazer":
      return "lazer";
    case "lojas":
      return "outros";
    case "delivery":
      return "restaurante";
    case "outros":
      return "outros";
    default:
      return slug;
  }
}

function getConfigBySlug(slug: string): CategoryConfig | null {
  switch (slug) {
    case "restaurante":
      return CATEGORY_CONFIGS.restaurante;
    case "mercado":
      return CATEGORY_CONFIGS.mercado;
    case "farmacia":
      return CATEGORY_CONFIGS.farmacia;
    case "saude":
      return CATEGORY_CONFIGS.saude;
    case "educacao":
      return CATEGORY_CONFIGS.educacao;
    case "servicos":
      return CATEGORY_CONFIGS.servicos;
    case "lazer":
      return CATEGORY_CONFIGS.lazer;
    case "outros":
      return CATEGORY_CONFIGS.outros;
    default:
      return null;
  }
}

/** Resolve a category slug coming from the URL to a config */
export function getCategoryConfig(slug: string): CategoryConfig | null {
  const resolved = resolveCategorySlug(slug);
  return getConfigBySlug(resolved);
}

/** All categories for navigation */
export function getAllCategories(): CategoryConfig[] {
  return Object.values(CATEGORY_CONFIGS);
}
