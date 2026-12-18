/**
 * TerritoryIndicator
 *
 * Componente que exibe o território ativo de onde vêm os dados.
 *
 * Para páginas públicas (Empresas, Serviços, etc.):
 * - Mostra o território navegado (resolved da rota)
 * - Se não houver rota territorial, mostra "Todas as localidades"
 *
 * Para Comunidade:
 * - Mostra a localidade do perfil do usuário (onde ele mora)
 * - Passar userLocation para exibir a localidade do usuário
 *
 * Fail-closed (onda 324B): território presente mas não provado (nome
 * em branco/não-string, inativo, tipo/kind desconhecido, payload
 * ausente) nunca é afirmado como fato nem disfarçado de "Todas as
 * localidades" — mostra "Território não identificado". O rótulo segue
 * o tipo provado (cidade não vira "Bairro") e grupo só lista/conta
 * membros ativos, únicos e com nome provado.
 */

import { MapPin } from "lucide-react";
import type { ResolvedTerritory } from "@/core/routing/hooks/useResolveTerritoryFromUrl";
import type { Location } from "../types";
import { BRAZILIAN_STATES } from "../data/brazilianStates";
import { getCityStateFromResolved, getCityStateFromLocation, formatCityState } from "../utils/territoryHelpers";

interface TerritoryIndicatorProps {
  /** Território resolvido pela rota (para páginas públicas) */
  resolved?: ResolvedTerritory;
  /** Localização do usuário (para Comunidade) */
  userLocation?: Location | null;
  /** Classe CSS adicional */
  className?: string;
  /** Variante do componente: 'compact' (inline) ou 'header' (destaque) */
  variant?: 'compact' | 'header';
}

const TYPE_LABEL: Record<string, string> = {
  country: "País",
  state: "Estado",
  city: "Cidade",
  district: "Bairro",
  neighborhood: "Bairro",
};
const USER_TYPE_LABEL: Record<string, string> = {
  country: "Seu País",
  state: "Seu Estado",
  city: "Sua Cidade",
  district: "Seu Bairro",
  neighborhood: "Seu Bairro",
};
const UF_CODES = new Set(BRAZILIAN_STATES.map((s) => s.code.toUpperCase()));

function provenName(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Location só provada: objeto ativo, tipo conhecido e nome real. */
function provenLocation(value: unknown): { name: string; type: string } | null {
  if (!isRecord(value) || value.status !== "active") return null;
  const name = provenName(value.name);
  const type = typeof value.type === "string" ? value.type : "";
  if (!name || !(type in TYPE_LABEL)) return null;
  return { name, type };
}

/** Cidade/UF só afirmados como par provado (UF real, cidade real). */
function provenCityState(cityState: unknown): string {
  if (!isRecord(cityState)) return "";
  const city = provenName(cityState.city);
  const state = typeof cityState.state === "string" ? cityState.state.trim().toUpperCase() : "";
  if (!city || !UF_CODES.has(state)) return "";
  return formatCityState({ city, state });
}

interface Display {
  name: string;
  type: "group" | "location" | "user" | "none" | "unknown";
  subtitle: string;
  badge: string | null;
}

const UNKNOWN: Display = {
  name: "Território não identificado",
  type: "unknown",
  subtitle: "Não foi possível confirmar o território",
  badge: null,
};

function groupDisplay(group: unknown, resolved: ResolvedTerritory): Display {
  if (!isRecord(group) || group.status !== "active" || !Array.isArray(group.members)) {
    return UNKNOWN;
  }
  const name = provenName(group.name);
  if (!name) return UNKNOWN;

  const seen = new Set<string>();
  const names: string[] = [];
  for (const member of group.members) {
    const proven = provenLocation(member);
    if (!proven || (proven.type !== "district" && proven.type !== "neighborhood")) continue;
    const id = isRecord(member) && typeof member.id === "string" && member.id ? member.id : proven.name;
    if (seen.has(id)) continue;
    seen.add(id);
    names.push(proven.name);
  }

  let cityStateStr = "";
  try {
    cityStateStr = provenCityState(getCityStateFromResolved(resolved));
  } catch {
    cityStateStr = "";
  }
  const suffix = cityStateStr ? ` · ${cityStateStr}` : "";
  const subtitle =
    names.length === 0
      ? `Agrupamento territorial${suffix}`
      : names.length <= 3
        ? `${names.join(", ")}${suffix}`
        : `${names.slice(0, 3).join(", ")} e mais ${names.length - 3} bairros${suffix}`;
  return { name, type: "group", subtitle, badge: "Grupo" };
}

function resolveDisplay(
  resolved: ResolvedTerritory | undefined,
  userLocation: Location | null | undefined,
): Display {
  // Prioridade 1: Localização do usuário (Comunidade). Presente mas
  // não provada não cai em silêncio para o território da rota.
  if (userLocation !== null && userLocation !== undefined) {
    const proven = provenLocation(userLocation);
    if (!proven) return UNKNOWN;
    let cityStateStr = "";
    try {
      cityStateStr = provenCityState(getCityStateFromLocation(userLocation));
    } catch {
      cityStateStr = "";
    }
    const label = USER_TYPE_LABEL[proven.type];
    return {
      name: proven.name,
      type: "user",
      subtitle: `${label}${cityStateStr ? ` · ${cityStateStr}` : ""}`,
      badge: label,
    };
  }

  // Prioridade 2: Território da rota (páginas públicas)
  if (resolved !== null && resolved !== undefined) {
    if (!isRecord(resolved)) return UNKNOWN;
    if (resolved.kind === "group") return groupDisplay(resolved.group, resolved);
    if (resolved.kind !== "location") return UNKNOWN;
    const proven = provenLocation(resolved.location);
    if (!proven) return UNKNOWN;
    let cityStateStr = "";
    try {
      cityStateStr = provenCityState(getCityStateFromResolved(resolved));
    } catch {
      cityStateStr = "";
    }
    return {
      name: proven.name,
      type: "location",
      subtitle: `${TYPE_LABEL[proven.type]}${cityStateStr ? ` · ${cityStateStr}` : ""}`,
      badge: null,
    };
  }

  // Sem território específico (ausência provada, não erro disfarçado)
  return {
    name: "Todas as localidades",
    type: "none",
    subtitle: "Visualizando todos os resultados",
    badge: null,
  };
}

export function TerritoryIndicator({
  resolved,
  userLocation,
  className = "",
  variant = 'compact'
}: TerritoryIndicatorProps) {
  const display = resolveDisplay(resolved, userLocation);
  const safeClassName = typeof className === "string" ? className : "";

  // Variante header (destaque no topo da página)
  if (variant === 'header') {
    return (
      <div className={`border-b border-border bg-gradient-to-br from-teal-500/5 via-teal-500/3 to-transparent ${safeClassName}`}>
        <div className="px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-teal-500/12 flex items-center justify-center flex-shrink-0">
              <MapPin className="h-4 w-4 text-teal-500" />
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-sm font-semibold text-foreground leading-tight truncate">
                {display.name}
              </h1>
              <p className="text-[10px] text-muted-foreground mt-0.5 truncate">
                {display.subtitle}
              </p>
            </div>
            {display.type === "group" && (
              <span className="text-[9px] bg-teal-500/15 text-teal-600 dark:text-teal-400 px-2 py-1 rounded-full border border-teal-500/25 font-medium uppercase flex-shrink-0">
                Grupo
              </span>
            )}
            {display.type === "user" && display.badge && (
              <span className="text-[9px] bg-blue-500/15 text-blue-600 dark:text-blue-400 px-2 py-1 rounded-full border border-blue-500/25 font-medium uppercase flex-shrink-0">
                {display.badge}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Variante compact (inline, original)
  return (
    <div className={`flex items-center gap-2 text-sm ${safeClassName}`}>
      <MapPin className="h-4 w-4 text-primary" />
      <span className="font-medium text-foreground">{display.name}</span>
      {display.type === "group" && (
        <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded">
          Grupo Territorial
        </span>
      )}
      {display.type === "user" && display.badge && (
        <span className="text-xs bg-blue-500/10 text-blue-500 px-2 py-0.5 rounded">
          {display.badge}
        </span>
      )}
    </div>
  );
}
