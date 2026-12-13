import { GASTRONOMY_PUBLIC_ROUTE_SEGMENTS } from "@/core/verticals/gastronomy/routes/gastronomyPublicRoutes";
import type { CuisineType } from "@/core/verticals/gastronomy";
import { normalizeText } from "./directoryUtils";
import { DEMO_PLACE_ID, getMenuById, type PlaceMenu } from "./foodMenus";
import { NORDESTE_BASE } from "./areas";
import { BUSINESSES, HOOD_LABELS, type HoodSlug, type TerritoryBusiness } from "./territoryContent";

/**
 * Catálogo de gastronomia montado a partir das empresas verificadas do território.
 * Não depende do Complexo: troque a fonte de dados e o catálogo funciona para qualquer bairro.
 */
export type FoodPlace = TerritoryBusiness & {
  /** Identificador legível da URL: /gastronomia/<slug>. */
  slug: string;
  /** Culinária na taxonomia do motor de Gastronomia (filtros, perfil do lojista). */
  cuisine: CuisineType;
  hoodLabel: string;
  whatsapp: string | null;
  haystack: string;
  /** Coordenada exata do estabelecimento, quando existir na base. */
  geo?: GeoPoint;
  /** Horário de funcionamento, quando existir na base. */
  hours?: OpeningHours;
};

/**
 * Ãcone de linha, nome curto e culinária do motor (`CuisineType`) de cada tipo de comida.
 * Ã‰ a ponte única entre as categorias do portal e a taxonomia de Gastronomia do site.
 */
export const FOOD_KINDS: Record<string, { icon: string; short: string; cuisine: CuisineType }> = {
  Pizzaria: { icon: "M4 20 12 3l8 17zM9.5 14h.01M14 13h.01M12 9h.01M6 16c4 1.5 8 1.5 12 0", short: "Pizza", cuisine: "pizzaria" },
  "Restaurante e marmita": { icon: "M7 3v8a2 2 0 0 0 2 2v8M11 3v8M15 3c2 0 3 2 3 5s-1 5-3 5v8", short: "Restaurante", cuisine: "regional" },
  "Lanchonete e hambúrguer": { icon: "M4 10a8 5 0 0 1 16 0zM3 14h18M5 18h14a1 1 0 0 0 1-1v-1H4v1a1 1 0 0 0 1 1z", short: "Lanches", cuisine: "lanchonete" },
  "Café e padaria": { icon: "M4 8h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v2M12 3v2", short: "Café e padaria", cuisine: "cafeteria" },
  "Açaí e sorveteria": { icon: "M3 11h18a9 9 0 0 1-18 0zM8 7c0-2 2-3 4-3s4 1 4 3", short: "Açaí", cuisine: "sorveteria" },
  "Bar e petiscos": { icon: "M6 7h10v13H6zM16 10h2a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-2M6 7a3 3 0 0 1 5-2 3 3 0 0 1 5 2", short: "Bar", cuisine: "bar" },
  "Espetinho e churrasco": { icon: "M4 20 20 4M9 9l3 3M12 6l3 3M6 12l3 3", short: "Churrasco", cuisine: "churrascaria" },
  "Acarajé e baiana": { icon: "M4 13c0-4 3.6-7 8-7s8 3 8 7-3.6 5-8 5-8-1-8-5zM8 12c2 1 6 1 8 0", short: "Acarajé", cuisine: "baiana" },
  "Doceria e confeitaria": { icon: "M6 11h12l-1.5 9h-9zM6 11a6 6 0 0 1 12 0M12 5V3", short: "Doces", cuisine: "doceria" },
  "Comida japonesa": { icon: "M4 15a8 3 0 0 0 16 0v-3a8 3 0 0 0-16 0zM4 12a8 3 0 0 0 16 0M17 3 9 11M21 4l-9 8", short: "Japonesa", cuisine: "japonesa" },
  Outros: { icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z", short: "Outros", cuisine: "outros" },
};

const FOOD_KIND_BY_NORMALIZED = new Map(
  Object.entries(FOOD_KINDS).map(([key, kind]) => [normalizeText(key), kind]),
);

export function foodKind(category: string) {
  // Categoria da base pode vir com acento/caixa diferentes da chave do mapa:
  // sem normalizar, Lanches/Cafe/Acai/Acaraje caiam todos em "Outros".
  return FOOD_KINDS[category] ?? FOOD_KIND_BY_NORMALIZED.get(normalizeText(category)) ?? FOOD_KINDS.Outros;
}

/* â”€â”€ localização â”€â”€ */
export type GeoPoint = { lat: number; lng: number };

/**
 * Centro oficial de cada bairro (base de bairros de Salvador já usada pelo projeto,
 * ver core/routing/utils/publicTerritoryFallbacks.ts). Enquanto as empresas não têm
 * coordenadas próprias, a distÃ¢ncia é medida até o centro do bairro delas.
 */
export const HOOD_CENTERS: Partial<Record<HoodSlug, GeoPoint>> = {
  "nordeste-de-amaralina": { lat: -13.00912935, lng: -38.47367582 },
  "santa-cruz": { lat: -13.00369176, lng: -38.47539865 },
  "vale-das-pedrinhas": { lat: -13.00852241, lng: -38.4803529 },
  "chapada-do-rio-vermelho": { lat: -13.00516291, lng: -38.48064788 },
};

export function distanceMeters(a: GeoPoint, b: GeoPoint): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.max(50, Math.round(m / 50) * 50)} m`;
  return `${(m / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;
}

/** Tempo a pé aproximado (80 m por minuto); só faz sentido até ~3 km. */
export function walkingMinutes(m: number): number | null {
  if (m > 3000) return null;
  return Math.max(1, Math.round(m / 80));
}

/* â”€â”€ horário de funcionamento (pronto para quando o dado existir) â”€â”€ */
/** Dia da semana (0 = domingo) â†’ faixas "HH:MM"â€“"HH:MM". */
export type OpeningHours = Partial<Record<0 | 1 | 2 | 3 | 4 | 5 | 6, [string, string][]>>;
export type OpenStatus = "aberto" | "fechado" | "sem-horario";

export function openStatus(hours: OpeningHours | undefined, now = new Date()): OpenStatus {
  if (!hours) return "sem-horario";
  const day = now.getDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6;
  const yesterday = ((day + 6) % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  // Faixa que vira a meia-noite (ex.: sexta 18:00-02:00) continua aberta na
  // madrugada do dia seguinte; olhar so o dia atual fechava bar/lanche as 01:00.
  const openToday = (hours[day] ?? []).some(([from, to]) => {
    const f = toMin(from);
    const t = toMin(to);
    if (t === f) return f === 0; // so 00:00-00:00 = 24 horas; faixa igual nao-zero nao abre o dia todo
    return t > f ? minutes >= f && minutes < t : minutes >= f;
  });
  const openFromYesterday = (hours[yesterday] ?? []).some(([from, to]) => {
    const f = toMin(from);
    const t = toMin(to);
    return t < f && minutes < t;
  });
  return openToday || openFromYesterday ? "aberto" : "fechado";
}

/** Celular de Salvador (DDD 71 + 9 dígitos começando com 9) vira link de WhatsApp. */
export function whatsappNumber(phone: string): string | null {
  const raw = phone.replace(/\D/g, "");
  // Base pode trazer o numero com ou sem codigo do pais (+55).
  const digits = raw.length === 13 && raw.startsWith("55") ? raw.slice(2) : raw;
  if (digits.length === 11 && digits[2] === "9") return `55${digits}`;
  return null;
}

export function whatsappHref(number: string, placeName: string, text?: string): string {
  const message = text ?? `Olá, ${placeName}! Encontrei vocês no Achegue-se.`;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

export function telHref(phone: string): string {
  const raw = phone.replace(/\D/g, "");
  const digits = (raw.length === 12 || raw.length === 13) && raw.startsWith("55") ? raw.slice(2) : raw;
  return `tel:+55${digits}`;
}

export function instagramHref(handle: string): string {
  return `https://www.instagram.com/${handle.replace(/^@/, "")}/`;
}

export function mapsHref(place: FoodPlace, city = "Salvador, BA"): string {
  const q = [place.name, place.address, place.hoodLabel, city].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const BASE_PLACES = BUSINESSES.filter((b) => b.group === "comer");
const SLUG_COUNT = new Map<string, number>();
BASE_PLACES.forEach((b) => SLUG_COUNT.set(slugify(b.name), (SLUG_COUNT.get(slugify(b.name)) ?? 0) + 1));

/** Segmentos que o motor usa em /gastronomia/<segmento> (favoritos, pedidos): nunca viram slug de lugar. */
const RESERVED_SLUGS: ReadonlySet<string> = new Set(Object.values(GASTRONOMY_PUBLIC_ROUTE_SEGMENTS));

export const FOOD_PLACES: FoodPlace[] = BASE_PLACES.map((b) => {
  const base = slugify(b.name) || `lugar-${b.id}`;
  const clash = (SLUG_COUNT.get(slugify(b.name)) ?? 0) > 1 || RESERVED_SLUGS.has(base);
  return {
    ...b,
    slug: clash ? `${base}-${b.id}` : base,
    cuisine: foodKind(b.category).cuisine,
    hoodLabel: HOOD_LABELS[b.hood],
    whatsapp: b.phone ? whatsappNumber(b.phone) : null,
    haystack: normalizeText(`${b.name} ${b.category} ${foodKind(b.category).short} ${b.address} ${HOOD_LABELS[b.hood]}`),
  };
}).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

/** Estabelecimento fictício, só em desenvolvimento, para ver o cardápio digital funcionando. Nunca é listado. */
const DEMO_PLACE: FoodPlace | null = import.meta.env.DEV
  ? {
      id: DEMO_PLACE_ID,
      slug: "exemplo",
      name: "Cozinha Exemplo (demonstração)",
      category: "Restaurante e marmita",
      group: "comer",
      hood: "nordeste-de-amaralina",
      address: "Endereço fictício, s/n",
      phone: "",
      instagram: "",
      website: "",
      cuisine: "regional",
      hoodLabel: HOOD_LABELS["nordeste-de-amaralina"],
      whatsapp: "5571900000000",
      haystack: "",
    }
  : null;

export function findPlaceBySlug(slug: string): FoodPlace | null {
  return FOOD_PLACES.find((p) => p.slug === slug) ?? (DEMO_PLACE && DEMO_PLACE.slug === slug ? DEMO_PLACE : null);
}

export function findPlaceById(id: number): FoodPlace | null {
  return FOOD_PLACES.find((p) => p.id === id) ?? null;
}

export function placePath(place: FoodPlace): string {
  return `${NORDESTE_BASE}/gastronomia/${place.slug}`;
}

/** Cardápio publicado do estabelecimento (null = ainda não cadastrado). */
export function getMenu(place: FoodPlace): PlaceMenu | null {
  return getMenuById(place.id);
}

export function hasMenu(place: FoodPlace): boolean {
  return getMenu(place) !== null;
}

export const MENU_COUNT = FOOD_PLACES.filter(hasMenu).length;

export function formatDateBR(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** Tipos presentes no catálogo, do mais comum para o menos comum. */
export const FOOD_CATEGORIES: { category: string; count: number }[] = (() => {
  const counts = new Map<string, number>();
  FOOD_PLACES.forEach((p) => counts.set(p.category, (counts.get(p.category) ?? 0) + 1));
  return [...counts.entries()]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category, "pt-BR"));
})();

export const FOOD_HOODS: HoodSlug[] = (() => {
  const set = new Set(FOOD_PLACES.map((p) => p.hood));
  return (Object.keys(HOOD_LABELS) as HoodSlug[]).filter((h) => set.has(h));
})();

export type FoodSort = "az" | "bairro" | "perto";

export function filterFood(
  places: FoodPlace[],
  { q, kind, hood, onlyWhats, onlyInsta, onlyOpen, sort, origin }: {
    q: string; kind: string; hood: string; onlyWhats: boolean; onlyInsta: boolean; onlyOpen: boolean; sort: FoodSort; origin: GeoPoint | null;
  },
): FoodPlace[] {
  const terms = normalizeText(q).split(/\s+/).filter(Boolean);
  const out = places.filter((p) => {
    if (kind && p.category !== kind) return false;
    if (hood && p.hood !== hood) return false;
    if (onlyWhats && !p.whatsapp) return false;
    if (onlyInsta && !p.instagram) return false;
    if (onlyOpen && openStatus(p.hours) !== "aberto") return false;
    return terms.every((t) => p.haystack.includes(t));
  });
  if (sort === "perto" && origin) {
    return [...out].sort((a, b) => (placeDistance(a, origin) ?? Infinity) - (placeDistance(b, origin) ?? Infinity));
  }
  if (sort === "bairro") {
    return [...out].sort((a, b) => a.hoodLabel.localeCompare(b.hoodLabel, "pt-BR") || a.name.localeCompare(b.name, "pt-BR"));
  }
  return out;
}

/** DistÃ¢ncia até o estabelecimento (exata se houver coordenada; senão, até o centro do bairro). */
export function placeDistance(place: FoodPlace, origin: GeoPoint): number | null {
  const target = place.geo ?? HOOD_CENTERS[place.hood];
  return target ? distanceMeters(origin, target) : null;
}

export const HAS_HOURS = FOOD_PLACES.some((p) => p.hours);
export const WHATS_COUNT = FOOD_PLACES.filter((p) => p.whatsapp).length;
