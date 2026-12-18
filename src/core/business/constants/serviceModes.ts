/**
 * SSOT: Modos de atendimento
 *
 * Este e o unico lugar onde modos de atendimento sao definidos.
 * Usado em qualquer superficie que precise exibir ou editar esses modos.
 */

import {
  Globe,
  Home,
  ShoppingBag,
  Store,
  Truck,
  UtensilsCrossed,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface ServiceMode {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  color: string;
  bgColor: string;
  borderColor: string;
  hasAreas?: boolean;
}

export const SERVICE_MODES: readonly ServiceMode[] = [
  {
    id: "presencial",
    label: "Atendimento Presencial",
    description: "Clientes visitam o estabelecimento",
    icon: Store,
    color: "text-territory-brand",
    bgColor: "bg-territory-brand/10",
    borderColor: "border-territory-brand/20",
  },
  {
    id: "delivery",
    label: "Delivery",
    description: "Entrega no endereco do cliente",
    icon: Truck,
    color: "text-territory-brand",
    bgColor: "bg-territory-brand/10",
    borderColor: "border-territory-brand/20",
    hasAreas: true,
  },
  {
    id: "retirada",
    label: "Retirada",
    description: "Cliente retira o pedido no local",
    icon: ShoppingBag,
    color: "text-territory-brand",
    bgColor: "bg-territory-brand/10",
    borderColor: "border-territory-brand/20",
  },
  {
    id: "consumo_local",
    label: "Consumo no Local",
    description: "Ambiente para consumo no estabelecimento",
    icon: UtensilsCrossed,
    color: "text-territory-brand",
    bgColor: "bg-territory-brand/10",
    borderColor: "border-territory-brand/20",
  },
  {
    id: "domicilio",
    label: "Atendimento a Domicílio",
    description: "Profissional vai ate o cliente",
    icon: Home,
    color: "text-territory-brand",
    bgColor: "bg-territory-brand/10",
    borderColor: "border-territory-brand/20",
    hasAreas: true,
  },
  {
    id: "online",
    label: "Atendimento Online",
    description: "Atendimento remoto (videochamada, chat)",
    icon: Globe,
    color: "text-territory-brand",
    bgColor: "bg-territory-brand/10",
    borderColor: "border-territory-brand/20",
  },
] as const;

/**
 * Chave de comparacao do modo gravado: ignora caixa, acentos (NFD,
 * mesmo padrao de specialties), separador do id (`consumo_local` x
 * "consumo local"/"consumo-local") e espacos repetidos. Sem isso a
 * grafia acentuada do rotulo ("Atendimento a Domicílio", residual
 * 333A/334A/348A) nao casava: o modo provado sumia das superficies que
 * filtram pelo catalogo e duplicava na selecao do editor. So a chave
 * normaliza — texto fora do catalogo segue preservado como declarado.
 */
const normalizeServiceModeKey = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Resolve um modo gravado pelo id OU pelo rotulo do catalogo, sem
 * caixa/acentos/separador/espacos. O seletor grava ids, mas
 * `modos_atendimento` vem de metadata e pode carregar rotulo/variante
 * de legado. Mesmo contrato da onda30/31: canoniza o provado, preserva
 * o texto declarado pela empresa e vazio vira ausencia ("").
 */
export const getServiceModeById = (id: string): ServiceMode | undefined => {
  const normalized = normalizeServiceModeKey(id);
  if (!normalized) return undefined;
  return SERVICE_MODES.find(
    (mode) =>
      normalizeServiceModeKey(mode.id) === normalized ||
      normalizeServiceModeKey(mode.label) === normalized,
  );
};

export const getServiceModeLabel = (id: string): string => {
  const mode = getServiceModeById(id);
  if (mode) return mode.label;
  return id.trim();
};

export const getServiceModeIcon = (id: string): LucideIcon | undefined => {
  return getServiceModeById(id)?.icon;
};

export const getServiceModeColor = (id: string): string => {
  return getServiceModeById(id)?.color || "text-muted-foreground";
};

export const serviceModeSupportAreas = (id: string): boolean => {
  return getServiceModeById(id)?.hasAreas || false;
};

/**
 * Selecao normalizada de modos de atendimento (onda32). Mesmo defeito e
 * mesmo contrato das facilidades: `modos_atendimento` vem de metadata e
 * pode carregar rotulo/variante de legado; comparar `selected.includes(id)`
 * exato fazia o modo gravado como rotulo nao aparecer marcado no editor
 * e o toggle duplicar a entrada (id + rotulo do mesmo modo). Canoniza o
 * provado pro id, preserva o texto declarado, deduplica e descarta
 * vazio, na ordem de primeira aparicao.
 */
export const normalizeServiceModeSelection = (
  selected: readonly string[],
): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of selected) {
    const mode = getServiceModeById(entry);
    const canonical = mode ? mode.id : entry.trim();
    if (!canonical) continue;
    const key = mode
      ? `id:${mode.id}`
      : `text:${normalizeServiceModeKey(canonical)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(canonical);
  }
  return result;
};

export const isServiceModeSelected = (
  selected: readonly string[],
  modeId: string,
): boolean => normalizeServiceModeSelection(selected).includes(modeId);

/**
 * Toggle sobre a selecao JA normalizada: desmarcar remove o id (nunca
 * deixa a variante/rotulo orfa) e marcar adiciona o id uma unica vez.
 */
export const toggleServiceModeSelection = (
  selected: readonly string[],
  modeId: string,
): string[] => {
  const normalized = normalizeServiceModeSelection(selected);
  return normalized.includes(modeId)
    ? normalized.filter((m) => m !== modeId)
    : [...normalized, modeId];
};

export type ServiceModeId = typeof SERVICE_MODES[number]["id"];
