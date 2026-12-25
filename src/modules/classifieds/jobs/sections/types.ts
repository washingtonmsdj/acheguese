/**
 * Types compartilhados para as sections de Vagas
 * 
 * SSOT: Todas as sections recebem props tipadas e validadas
 * Sem gambiarras: Props explícitas, sem "any" ou "unknown"
 */

import type { NavigateFunction } from "react-router-dom";
import type { AuthUser } from "@/core/auth/services/types";
import type {
  Vaga as VagaModel,
  VagaSortOption as VagaSortOptionModel,
  VagaContrato as VagaContratoModel,
  VagaModalidade as VagaModalidadeModel,
  VagaNivel as VagaNivelModel,
} from "../types/vagas.types";
export type {
  Vaga,
  VagaSortOption,
  VagaContrato,
  VagaModalidade,
  VagaNivel,
} from "../types/vagas.types";

// ============================================
// Base Props (compartilhadas por todas)
// ============================================

export interface BaseSectionProps {
  readonly cityName: string;
  readonly locationId: string | null;
  readonly state: string | undefined;
  readonly city: string | undefined;
  readonly navigate: NavigateFunction;
}

// ============================================
// Vaga (item da listagem)
// ============================================

// ============================================
// Filters (filtros de busca)
// ============================================

export interface VagasFilters {
  readonly search?: string | null;
  readonly categoria: string | null;
  readonly contrato: VagaContratoModel | null;
  readonly modalidade: VagaModalidadeModel | null;
  readonly nivel: VagaNivelModel | null;
  readonly bairroId: string | null;
  readonly hasSalary: boolean | null;
}

export type UpdateVagasFilter = <K extends keyof VagasFilters>(
  key: K,
  value: VagasFilters[K],
) => void;

export type VagasUser =
  | (AuthUser & { user_metadata?: Record<string, unknown> })
  | null;

// ============================================
// Bairro (para filtro)
// ============================================

export interface Bairro {
  readonly id: string;
  readonly nome: string;
  readonly count: number;
}

// ============================================
// Stats (estatísticas)
// ============================================

export interface VagasStats {
  readonly icon: React.ComponentType<{ className?: string }>;
  readonly value: string;
  readonly label: string;
  readonly color: string;
}

// ============================================
// How It Works (passo a passo)
// ============================================

export interface HowItWorksStep {
  readonly step: string;
  readonly icon: React.ComponentType<{ className?: string }>;
  readonly title: string;
  readonly description: string;
}

// ============================================
// Permission (permissão para publicar)
// ============================================

export interface PublishPermission {
  readonly canPublish: boolean;
  readonly message: string;
}

// ============================================
// Section Props Específicas
// ============================================

export interface VagasHeroSectionProps extends BaseSectionProps {
  readonly total: number;
  readonly user: VagasUser;
  readonly permission: PublishPermission;
  readonly isLoadingPermission: boolean;
  readonly onOpenPublish: () => void;
}

export interface VagasFiltrosSectionProps extends BaseSectionProps {
  readonly total: number;
  readonly isLoading: boolean;
  readonly filters: VagasFilters;
  readonly updateFilter: UpdateVagasFilter;
  readonly clearFilters: () => void;
  readonly hasActiveFilters: boolean;
  readonly sort: VagaSortOptionModel;
  readonly setSort: (sort: VagaSortOptionModel) => void;
  readonly bairros: readonly Bairro[];
  readonly isErrorBairros: boolean;
  readonly onRetryBairros: () => void;
}

export interface VagasListagemSectionProps extends BaseSectionProps {
  readonly vagas: readonly VagaModel[];
  readonly vagasUrgentes: readonly VagaModel[];
  readonly vagasDestaque: readonly VagaModel[];
  readonly isErrorUrgentes: boolean;
  readonly onRetryUrgentes: () => void;
  readonly isErrorDestaque: boolean;
  readonly onRetryDestaque: () => void;
  readonly total: number;
  readonly hasMore: boolean;
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly isFetchingNextPage: boolean;
  /** Falha na página seguinte: lista fica, alerta inline com retry. */
  readonly isFetchNextPageError: boolean;
  readonly hasActiveFilters: boolean;
  readonly clearFilters: () => void;
  readonly onRetry: () => void;
  readonly fetchNextPage: () => void;
  readonly onVagaClick: (slug: string) => void;
  readonly variant?: "grid" | "list" | "compact" | "featured";
}

export interface VagasFooterSectionProps extends BaseSectionProps {
  readonly user: VagasUser;
  readonly permission: PublishPermission;
  readonly isLoadingPermission: boolean;
  readonly onOpenPublish: () => void;
}

// ============================================
// Section Map Type (para type safety)
// ============================================

export type VagasSectionId =
  | "hero"
  | "filtros"
  | "listagem"
  | "footer";

export type SectionPropsMap = {
  readonly hero: VagasHeroSectionProps;
  readonly filtros: VagasFiltrosSectionProps;
  readonly listagem: VagasListagemSectionProps;
  readonly footer: VagasFooterSectionProps;
};
