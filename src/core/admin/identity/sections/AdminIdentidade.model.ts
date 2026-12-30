/**
 * Estados honestos do painel Admin Identidade.
 *
 * Erro de atualização nunca apaga leitura confirmada, ausência de leitura
 * nunca vira zero/vazio e detalhe de outro perfil nunca é exibido como se
 * fosse o selecionado.
 */

import type { ProfileListItem, ProfileStats } from "./types";
import type { AdminProfileIdentityDetail } from "@/core/admin";

/** Contagem só é fato se for inteiro >= 0; NaN/negativo/fração não viram 0. */
export function identityCount(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : null;
}

export type IdentityStatsState =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "no-reading" }
  | { kind: "ready"; stats: ProfileStats; stale: boolean };

export function deriveIdentityStatsState(
  stats: ProfileStats | null | undefined,
  loading: boolean,
  error: boolean,
): IdentityStatsState {
  if (stats) return { kind: "ready", stats, stale: error };
  if (loading) return { kind: "loading" };
  if (error) return { kind: "error" };
  return { kind: "no-reading" };
}

export interface IdentityPagination {
  currentPage: number;
  totalPages: number;
  totalItems: number;
}

export type IdentityTableState =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "no-reading" }
  | { kind: "empty" }
  | { kind: "out-of-range"; totalItems: number }
  | {
      kind: "ready";
      profiles: readonly ProfileListItem[];
      stale: boolean;
      pagination: IdentityPagination | null;
    };

function derivePagination(
  page: number,
  totalPages: number | undefined,
  totalItems: number | undefined,
  rowCount: number,
): IdentityPagination | null {
  const pages = identityCount(totalPages);
  const items = identityCount(totalItems);
  const current = identityCount(page);
  if (
    pages === null ||
    pages < 1 ||
    items === null ||
    items < rowCount ||
    current === null ||
    current < 1 ||
    current > pages
  ) {
    return null;
  }
  return { currentPage: current, totalPages: pages, totalItems: items };
}

export function deriveIdentityTableState(input: {
  profiles: readonly ProfileListItem[] | undefined;
  loading: boolean;
  error: boolean;
  page: number;
  totalPages: number | undefined;
  totalItems: number | undefined;
}): IdentityTableState {
  const { profiles, loading, error, page, totalPages, totalItems } = input;
  if (profiles && profiles.length > 0) {
    return {
      kind: "ready",
      profiles,
      stale: error,
      pagination: derivePagination(page, totalPages, totalItems, profiles.length),
    };
  }
  if (loading && !profiles) return { kind: "loading" };
  if (error && !profiles) return { kind: "error" };
  if (!profiles) return { kind: "no-reading" };
  // Página vazia com total confirmado > 0 não é "nenhum perfil nos filtros":
  // a página pedida ficou além do resultado atual.
  const items = identityCount(totalItems);
  if (items !== null && items > 0) {
    return { kind: "out-of-range", totalItems: items };
  }
  if (items === null) return { kind: "no-reading" };
  return { kind: "empty" };
}

export type IdentityDetailState =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "no-reading" }
  | { kind: "not-found" }
  | { kind: "mismatch" }
  | { kind: "ready"; detail: AdminProfileIdentityDetail; stale: boolean };

export function deriveIdentityDetailState(input: {
  detail: AdminProfileIdentityDetail | null | undefined;
  profileId: string | null;
  loading: boolean;
  error: boolean;
}): IdentityDetailState {
  const { detail, profileId, loading, error } = input;
  if (detail) {
    // Identidade exata: detalhe de outro perfil não é o selecionado.
    if (!profileId || detail.profile.id !== profileId) {
      return { kind: "mismatch" };
    }
    return { kind: "ready", detail, stale: error };
  }
  if (loading) return { kind: "loading" };
  if (error) return { kind: "error" };
  // null explícito do serviço = perfil não encontrado; undefined = sem leitura.
  if (detail === null) return { kind: "not-found" };
  return { kind: "no-reading" };
}

/** Remove duplicados preservando ordem (keys e badges não se repetem). */
export function uniqueStrings<T extends string>(values: readonly T[]): T[] {
  return [...new Set(values.filter((value) => value.trim().length > 0))];
}

export function identityText(
  value: string | null | undefined,
  fallback: string,
): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}
