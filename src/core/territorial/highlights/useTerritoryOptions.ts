/**
 * useTerritoryOptions
 *
 * Carrega dinamicamente os territorios disponiveis para selecao no admin:
 * - Territorial groups ativos
 * - Bairros ativos da cidade ancora
 *
 * Fail-closed: cidade âncora não resolvida/provada é ERRO (nunca lista
 * vazia afirmando "nenhum território"); localidade/grupo malformado ou
 * duplicado ambíguo reprova a leitura inteira em vez de virar opção.
 * Vazio só é legítimo com âncora provada e zero localidades.
 */

import { useQuery } from "@tanstack/react-query";
import { TERRITORY_CONFIG } from "@/core/routing/config/territory";
import { territorialGroupService } from "@/core/territorial";
import { createLocationRepository } from "@/core/location/repositories/createLocationRepository";
import { findSelectableLocalities } from "@/core/location/helpers/territorialResolver";
import { LocationStatus, LocationType } from "@/core/location/types";
import type { HighlightTerritoryType } from "./types";

export interface TerritoryOption {
  ref_id: string;
  label: string;
  type: HighlightTerritoryType;
}

function nonBlank(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function resolveAnchorCityId(providedAnchorCityId?: string): Promise<string> {
  const provided = nonBlank(providedAnchorCityId);
  if (provided) return provided;

  const locationRepo = createLocationRepository();
  const anchorCityPath = `/${TERRITORY_CONFIG.launch.country}/${TERRITORY_CONFIG.launch.state}/${TERRITORY_CONFIG.launch.city}`;
  const anchorCity: unknown = await locationRepo.findByPath(anchorCityPath);
  const id = isRecord(anchorCity) ? nonBlank(anchorCity.id) : null;
  if (
    !id ||
    !isRecord(anchorCity) ||
    anchorCity.type !== LocationType.CITY ||
    anchorCity.status !== LocationStatus.ACTIVE
  ) {
    throw new Error("Cidade âncora territorial não resolvida");
  }
  return id;
}

function parseDistrictOptions(value: unknown): TerritoryOption[] {
  if (!Array.isArray(value)) {
    throw new Error("Territórios inválidos: localidades fora do contrato");
  }
  const byId = new Map<string, TerritoryOption>();
  for (const entry of value) {
    const id = isRecord(entry) ? nonBlank(entry.id) : null;
    const label = isRecord(entry) ? nonBlank(entry.name) : null;
    if (
      !id ||
      !label ||
      !isRecord(entry) ||
      entry.status !== LocationStatus.ACTIVE ||
      (entry.type !== LocationType.NEIGHBORHOOD &&
        entry.type !== LocationType.DISTRICT)
    ) {
      throw new Error("Territórios inválidos: localidade não provada");
    }
    const existing = byId.get(id);
    if (existing && existing.label !== label) {
      throw new Error("Territórios inválidos: localidade duplicada ambígua");
    }
    byId.set(id, { ref_id: id, label, type: "location" });
  }
  return [...byId.values()].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

export function useTerritoryOptions(anchorCityId?: string) {
  return useQuery({
    queryKey: ["territory-options", anchorCityId ?? "auto"],
    queryFn: async (): Promise<TerritoryOption[]> => {
      const resolvedAnchorCityId = await resolveAnchorCityId(anchorCityId);

      const districtOptions = parseDistrictOptions(
        await findSelectableLocalities(resolvedAnchorCityId),
      );
      const groupMap = new Map<string, TerritoryOption>();

      await Promise.all(
        districtOptions.map(async (district) => {
          const groups: unknown =
            await territorialGroupService.findGroupsContainingLocation(district.ref_id);
          if (!Array.isArray(groups)) {
            throw new Error("Territórios inválidos: grupos fora do contrato");
          }
          for (const group of groups) {
            if (!isRecord(group) || group.status !== LocationStatus.ACTIVE) continue;
            const id = nonBlank(group.id);
            const label = nonBlank(group.name);
            if (!id || !label) {
              throw new Error("Territórios inválidos: grupo ativo não provado");
            }
            const existing = groupMap.get(id);
            if (existing && existing.label !== label) {
              throw new Error("Territórios inválidos: grupo duplicado ambíguo");
            }
            groupMap.set(id, { ref_id: id, label, type: "group" });
          }
        }),
      );

      const groupOptions = Array.from(groupMap.values()).sort((a, b) =>
        a.label.localeCompare(b.label, "pt-BR"),
      );

      return [...groupOptions, ...districtOptions];
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });
}
