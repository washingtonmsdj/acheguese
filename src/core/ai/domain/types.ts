import { z } from "zod/v3";
import type { Coordinates } from "@/core/geospatial";
import type { TerritoryFilter } from "@/core/location/types";

export const AIIntentTypeSchema = z.enum([
  "business_search",
  "service_search",
  "unknown",
]);

export type AIIntentType = z.infer<typeof AIIntentTypeSchema>;

export const AI_EXECUTABLE_INTENT_TYPES = [
  "business_search",
  "service_search",
] as const satisfies readonly AIIntentType[];

export type AIExecutableIntentType =
  (typeof AI_EXECUTABLE_INTENT_TYPES)[number];

/**
 * Saneamento da saída do provider (Edge/LLM) no SSOT do schema:
 * `null` em campo opcional é ausência, não erro — sem isso uma
 * classificação válida caía inteira para o fallback local, que
 * desconhece termos fora do dicionário e recusa a busca como
 * `unknown`. Tipo desconhecido, raio fora da faixa e booleano
 * inválido seguem rejeitando (fail-closed para o fallback).
 */
function nullAsAbsent<T extends z.ZodTypeAny>(schema: T) {
  return z.preprocess(
    (value) => (value === null ? undefined : value),
    schema.optional(),
  );
}

/** Tag canônica: o formato exato que os handlers comparam. */
function canonicalizeTags(tags: readonly string[]): string[] {
  const canonical = tags
    .map((tag) =>
      tag.trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/^_+|_+$/g, ""),
    )
    .filter(Boolean);
  return [...new Set(canonical)];
}

export const AIIntentFiltersSchema = z.object({
  // Categoria em branco viraria `eq("   ")` nos serviços: vazio falso.
  category: z.preprocess(
    (value) =>
      typeof value === "string"
        ? value.trim() || undefined
        : value === null
          ? undefined
          : value,
    z.string().min(1).optional(),
  ),
  tags: z.preprocess(
    (value) => (value === null ? undefined : value),
    z.array(z.string()).default([]).transform(canonicalizeTags),
  ),
  radiusKm: nullAsAbsent(z.number().min(0.5).max(50)),
  delivery: nullAsAbsent(z.boolean()),
  urgent: nullAsAbsent(z.boolean()),
  priceHint: nullAsAbsent(z.enum(["cheap", "regular", "premium"])),
});

export const AIIntentSchema = z.object({
  type: AIIntentTypeSchema,
  query: z.string().trim().min(1),
  normalizedQuery: z.string().trim().min(1),
  // Confiança é só exibição: fora de [0,1] limita, não derruba a busca.
  confidence: z
    .number()
    .transform((value) => Math.min(1, Math.max(0, value))),
  filters: z.preprocess(
    (value) => (value === null ? undefined : value),
    AIIntentFiltersSchema.default({ tags: [] }),
  ),
  source: z.enum(["ai", "fallback"]),
});

export type AIIntent = z.infer<typeof AIIntentSchema>;
export type AIIntentFilters = z.infer<typeof AIIntentFiltersSchema>;

export interface IntentParserInput {
  query: string;
  locationId?: string;
}

export interface AIProvider {
  parseIntent(input: IntentParserInput): Promise<unknown>;
}

export interface AISearchContext {
  locationId?: string;
  territoryFilter?: TerritoryFilter;
  territoryLabel?: string;
  coordinates?: Coordinates | null;
}

export type AIActionContext = AISearchContext;

export type AIResultKind = "business" | "service";

export interface AIActionResultItem {
  id: string;
  kind: AIResultKind;
  title: string;
  subtitle?: string;
  description?: string;
  imageUrl?: string;
  url?: string;
  rating?: number;
  distanceMeters?: number;
  badges: string[];
}

export interface AIActionHandlerResult {
  items: AIActionResultItem[];
  /**
   * True when the displayed items are a proven or possible subset of the
   * matches (display cap reached or candidate pool exhausted). The count in
   * `items` must never be presented as the total when this is true.
   */
  truncated: boolean;
}

export interface AIActionResult {
  intent: AIIntent;
  items: AIActionResultItem[];
  truncated: boolean;
  message: string;
}

export interface AIOrchestratorSearchInput {
  query: string;
  context: AISearchContext;
  allowedIntentTypes: readonly AIExecutableIntentType[];
}
