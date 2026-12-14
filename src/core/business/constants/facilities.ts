/**
 * SSOT: Facilidades oferecidas por empresas
 * 
 * Este é o ÚNICO lugar onde facilidades são definidas.
 * Usado em:
 * - FacilitiesSelector (componente de edição)
 * - EmpresaDetailLandingPage (exibição pública)
 * - Qualquer outro lugar que precise exibir facilidades
 * 
 * REGRA: Nunca duplicar estas definições em outro arquivo!
 */

import { Wifi, ParkingSquare, Accessibility, Baby, Dog, AirVent, Utensils, Music } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface Facility {
  id: string;
  label: string;
  icon: LucideIcon;
  color: string;
  description?: string;
}

export const FACILITIES: readonly Facility[] = [
  { 
    id: "wifi", 
    label: "Wi-Fi Grátis", 
    icon: Wifi, 
    color: "text-territory-brand",
    description: "Internet sem fio gratuita para clientes"
  },
  { 
    id: "estacionamento", 
    label: "Estacionamento", 
    icon: ParkingSquare, 
    color: "text-territory-brand",
    description: "Vagas de estacionamento disponíveis"
  },
  { 
    id: "acessibilidade", 
    label: "Acessibilidade", 
    icon: Accessibility, 
    color: "text-territory-brand",
    description: "Acessível para pessoas com deficiência"
  },
  { 
    id: "kids", 
    label: "Espaço Kids", 
    icon: Baby, 
    color: "text-territory-brand",
    description: "Área dedicada para crianças"
  },
  { 
    id: "pet_friendly", 
    label: "Pet Friendly", 
    icon: Dog, 
    color: "text-territory-brand",
    description: "Aceita animais de estimação"
  },
  { 
    id: "ar_condicionado", 
    label: "Ar Condicionado", 
    icon: AirVent, 
    color: "text-territory-brand",
    description: "Ambiente climatizado"
  },
  { 
    id: "area_externa", 
    label: "Área Externa", 
    icon: Utensils, 
    color: "text-territory-brand",
    description: "Espaço ao ar livre"
  },
  { 
    id: "musica_ao_vivo", 
    label: "Música ao Vivo", 
    icon: Music, 
    color: "text-territory-brand",
    description: "Apresentações musicais"
  },
] as const;

// Helper functions
const normalizeFacilityKey = (value: string): string =>
  value.trim().toLowerCase();

/**
 * Resolve uma facilidade gravada pelo id OU pelo rotulo do catalogo,
 * sem caixa/espacos. As facilidades sao uma lista ABERTA declarada pela
 * empresa: o seletor grava ids do catalogo, o criar/editar grava texto
 * livre separado por virgula (rotulos ou texto proprio). Mesmo contrato
 * da onda30 (formas de pagamento): canoniza o que e provadamente do
 * catalogo e preserva o texto declarado; vazio vira ausencia ("").
 */
export const getFacilityById = (id: string): Facility | undefined => {
  const normalized = normalizeFacilityKey(id);
  if (!normalized) return undefined;
  return FACILITIES.find(
    (f) =>
      f.id.toLowerCase() === normalized ||
      f.label.toLowerCase() === normalized,
  );
};

export const getFacilityIcon = (id: string): LucideIcon | undefined => {
  return getFacilityById(id)?.icon;
};

export const getFacilityLabel = (id: string): string => {
  const facility = getFacilityById(id);
  if (facility) return facility.label;
  return id.trim();
};

export const getFacilityColor = (id: string): string => {
  return getFacilityById(id)?.color || "text-muted-foreground";
};

/**
 * Selecao normalizada de facilidades (onda32). A selecao gravada pode
 * misturar ids do catalogo (seletor), rotulos (criar/editar grava texto
 * livre) e variantes de caixa/espacos; comparar `selected.includes(id)`
 * exato fazia a facilidade gravada como rotulo nao aparecer marcada no
 * editor e o toggle adicionar o id AO LADO do rotulo (duplicada).
 * Canoniza cada entrada provadamente do catalogo pro id, preserva o
 * texto declarado fora do catalogo (trim), deduplica (id e rotulo da
 * mesma facilidade viram um id so; texto declarado deduplica pela forma
 * normalizada) e descarta vazio, na ordem de primeira aparicao.
 */
export const normalizeFacilitySelection = (
  selected: readonly string[],
): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of selected) {
    const facility = getFacilityById(entry);
    const canonical = facility ? facility.id : entry.trim();
    if (!canonical) continue;
    const key = facility
      ? `id:${facility.id}`
      : `text:${canonical.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(canonical);
  }
  return result;
};

export const isFacilitySelected = (
  selected: readonly string[],
  facilityId: string,
): boolean => normalizeFacilitySelection(selected).includes(facilityId);

/**
 * Toggle sobre a selecao JA normalizada: desmarcar remove o id (nunca
 * deixa a variante/rotulo orfa) e marcar adiciona o id uma unica vez.
 */
export const toggleFacilitySelection = (
  selected: readonly string[],
  facilityId: string,
): string[] => {
  const normalized = normalizeFacilitySelection(selected);
  return normalized.includes(facilityId)
    ? normalized.filter((f) => f !== facilityId)
    : [...normalized, facilityId];
};

// Type helper para IDs válidos
export type FacilityId = typeof FACILITIES[number]['id'];
