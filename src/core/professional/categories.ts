/**
 * SSOT runtime das categorias de profissionais.
 *
 * O tipo ProfessionalCategory (types.ts) e a lista abaixo sao a mesma
 * definicao vista de dois lados: `satisfies` quebra a compilacao se
 * divergirem. UI (rotulos/icones) continua em
 * modules/professionals/services/domain/professionalCategories.ts.
 */

import { slugifyTerritory } from "@/shared/utils/slugify";
import type { ProfessionalCategory } from "./types";

export const PROFESSIONAL_CATEGORIES = [
  "eletricista",
  "encanador",
  "pedreiro",
  "pintor",
  "diarista",
  "tecnico_celular",
  "mecanico",
  "chaveiro",
  "jardineiro",
  "saude",
  "beleza",
  "educacao",
  "tecnologia",
  "construcao",
  "consultoria",
  "design",
  "fotografia",
  "juridico",
  "contabilidade",
  "outros",
] as const satisfies readonly ProfessionalCategory[];

// Profissoes inequivocas cujo id canonico e outro. Termos ambiguos
// (arquiteto, marceneiro, tecnico, conserto, reparo) ficam de fora de
// proposito: sem categoria resolvida, a busca por texto ainda casa
// nome/descricao/service_category, sem afirmar filtro errado.
const PROFESSIONAL_CATEGORY_ALIASES: Readonly<Record<string, ProfessionalCategory>> = {
  advogado: "juridico",
  advogada: "juridico",
};

function isProfessionalCategory(value: string): value is ProfessionalCategory {
  return (PROFESSIONAL_CATEGORIES as readonly string[]).includes(value);
}

/**
 * Resolve texto livre (ex.: categoria vinda do provider de IA ou do
 * fallback local, "advogado"/"Eletricista"/"técnico celular") para o id
 * canonico gravado em service_category, ou undefined quando nao ha
 * correspondencia conhecida. Nunca devolve termo cru: um eq com valor
 * fora do dominio e vazio falso garantido.
 */
export function resolveProfessionalCategory(
  category: unknown,
): ProfessionalCategory | undefined {
  if (typeof category !== "string") return undefined;
  const normalized = slugifyTerritory(category).replace(/-/g, "_");
  if (!normalized) return undefined;

  const candidates = [
    normalized,
    normalized.replace(/s$/, ""),
    normalized.replace(/es$/, ""),
  ];
  for (const candidate of candidates) {
    if (isProfessionalCategory(candidate)) return candidate;
    const alias = PROFESSIONAL_CATEGORY_ALIASES[candidate];
    if (alias) return alias;
  }
  return undefined;
}
