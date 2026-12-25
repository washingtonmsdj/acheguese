/**
 * useFormattedTerritoryLabel
 *
 * SSOT: Formata o label do seletor baseado no MODO TERRITORIAL do usuário.
 *
 * REGRA FUNDAMENTAL:
 * - Seletor mostra o território do USUÁRIO, não o território da URL
 * - Modo "bairro" → Mostra o bairro do usuário
 * - Modo "cidade" → Mostra a cidade do usuário
 * - Visitante → Mostra o território de lançamento configurado
 *
 * Formato:
 * - Bairro: "Nome do Bairro (Cidade/UF)"
 * - Cidade: "Nome da Cidade/UF"
 *
 * Fail-closed: `path` é o path PÚBLICO canônico de `useUserTerritory`
 * (`/<uf>/<cidade>[/<bairro>]`) — a UF é o PRIMEIRO segmento, validada
 * contra o SSOT `BRAZILIAN_STATES`. Path fora dessa forma, UF inexistente,
 * nome em branco ou bairro de outra cidade nunca viram label apresentado
 * como fato: degrada para o nível honesto seguinte (cidade → fallback).
 */

import { useMemo } from 'react';
import { useUserTerritory } from './useUserTerritory';
import { useActiveTerritory } from './useActiveTerritory';
import { BRAZILIAN_STATES } from '../data/brazilianStates';
import { TERRITORY_CONFIG } from '@/core/routing/config/territory';
import { isValidSlug } from "@/shared/validation/validators/common.validators";

interface FormattedLabel {
  /** Label completo formatado */
  full: string;
  /** Label curto (apenas nome) */
  short: string;
  /** Subtítulo contextual */
  subtitle: string;
}

interface TerritoryLabelPlace {
  name: string;
  path: string;
}

const VALID_UFS = new Set(BRAZILIAN_STATES.map((state) => state.code));

function displayName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/** Parse estrito do path público: `/<uf>/<cidade>` ou `/<uf>/<cidade>/<bairro>`. */
function parsePublicPath(
  path: unknown,
  segments: 2 | 3,
): { uf: string; citySlug: string } | null {
  if (typeof path !== 'string') return null;
  const parts = path.split('/');
  if (parts.length !== segments + 1 || parts[0] !== '') return null;
  const [, uf, citySlug, districtSlug] = parts;
  if (!VALID_UFS.has(uf) || !isValidSlug(citySlug)) return null;
  if (segments === 3 && !isValidSlug(districtSlug)) return null;
  return { uf: uf.toUpperCase(), citySlug };
}

export function formatTerritoryLabel(input: {
  hasHome: boolean;
  territoryMode: string | null | undefined;
  homeDistrict: TerritoryLabelPlace | null | undefined;
  homeCity: TerritoryLabelPlace | null | undefined;
  fallbackName: string;
}): FormattedLabel {
  const { hasHome, territoryMode, homeDistrict, homeCity } = input;

  if (hasHome) {
    const cityName = displayName(homeCity?.name);
    const cityPath = parsePublicPath(homeCity?.path, 2);

    if (territoryMode === 'bairro' && homeDistrict && cityName && cityPath) {
      const districtName = displayName(homeDistrict.name);
      const districtPath = parsePublicPath(homeDistrict.path, 3);
      // Bairro só é pareado com a cidade da casa se UF e cidade coincidirem.
      if (
        districtName &&
        districtPath &&
        districtPath.uf === cityPath.uf &&
        districtPath.citySlug === cityPath.citySlug
      ) {
        return {
          full: `${districtName} (${cityName}/${cityPath.uf})`,
          short: districtName,
          subtitle: `${cityName}/${cityPath.uf}`,
        };
      }
    }

    if (cityName && cityPath) {
      return {
        full: `${cityName}/${cityPath.uf}`,
        short: cityName,
        subtitle: cityPath.uf,
      };
    }
  }

  const fallbackName = displayName(input.fallbackName) ?? 'Selecione seu local';
  return {
    full: fallbackName,
    short: fallbackName,
    subtitle: 'Selecione seu local',
  };
}

export function useFormattedTerritoryLabel(): FormattedLabel {
  const { homeDistrict, homeCity, hasHome } = useUserTerritory();
  const { territoryMode } = useActiveTerritory();

  return useMemo(
    () =>
      formatTerritoryLabel({
        hasHome,
        territoryMode,
        homeDistrict,
        homeCity,
        fallbackName: TERRITORY_CONFIG.launch.name,
      }),
    [hasHome, territoryMode, homeDistrict, homeCity],
  );
}
