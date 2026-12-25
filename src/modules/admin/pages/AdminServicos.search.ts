import { matchesNearbySearch } from "@/core/nearby/utils/nearbySearch";
import type { ProfessionalStatus } from "@/core/professional/types";

/** Rótulo de disponibilidade exibido no badge e pesquisável pelo texto. */
export function availabilityLabel(status: ProfessionalStatus): string {
  if (status === "active") return "Ativo";
  if (status === "inactive") return "Pausado";
  if (status === "suspended") return "Suspenso";
  return "Pendente";
}

export interface AdminProfessionalSearchFields {
  name?: string | null;
  category?: string | null;
  neighborhood?: string | null;
  status: ProfessionalStatus;
  is_verified?: boolean | null;
}

/**
 * Busca local de profissionais do admin pelo SSOT `matchesNearbySearch`:
 * acento/caixa dobrados dos dois lados e multi-termo AND em qualquer ordem
 * entre nome, categoria, bairro e os rótulos exibidos (disponibilidade e
 * "Verificado"). Consulta vazia/só espaços não filtra; termo impesquisável
 * (`%%%`/`___`) não casa nada, nunca lista tudo.
 */
export function matchesAdminProfessionalSearch(
  professional: AdminProfessionalSearchFields,
  search: string,
): boolean {
  if (!search.trim()) return true;
  return matchesNearbySearch(
    [
      professional.name ?? "",
      professional.category ?? "",
      (professional.category ?? "").replace(/_/g, " "),
      professional.neighborhood ?? "",
      availabilityLabel(professional.status),
      professional.is_verified ? "Verificado" : "",
    ].join(" "),
    search,
  );
}
