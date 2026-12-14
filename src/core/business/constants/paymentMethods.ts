/**
 * SSOT: Formas de pagamento
 * 
 * Este é o ÚNICO lugar onde formas de pagamento são definidas.
 * Usado em:
 * - PaymentMethodsSelector (componente de edição)
 * - EmpresaDetailLandingPage (exibição pública)
 * - Qualquer outro lugar que precise exibir formas de pagamento
 * 
 * REGRA: Nunca duplicar estas definições em outro arquivo!
 */

import { CreditCard, Banknote, Smartphone, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface PaymentMethod {
  id: string;
  label: string;
  icon: LucideIcon;
  color: string;
  bgColor: string;
  borderColor: string;
}

export const PAYMENT_METHODS: readonly PaymentMethod[] = [
  { 
    id: "pix", 
    label: "PIX", 
    icon: Smartphone, 
    color: "text-territory-brand",
    bgColor: "bg-territory-brand/10",
    borderColor: "border-territory-brand/20",
  },
  { 
    id: "credito", 
    label: "Cartão de Crédito", 
    icon: CreditCard, 
    color: "text-territory-brand",
    bgColor: "bg-territory-brand/10",
    borderColor: "border-territory-brand/20",
  },
  { 
    id: "debito", 
    label: "Cartão de Débito", 
    icon: CreditCard, 
    color: "text-territory-brand",
    bgColor: "bg-territory-brand/10",
    borderColor: "border-territory-brand/20",
  },
  { 
    id: "dinheiro", 
    label: "Dinheiro", 
    icon: Banknote, 
    color: "text-territory-brand",
    bgColor: "bg-territory-brand/10",
    borderColor: "border-territory-brand/20",
  },
  { 
    id: "vale-refeicao", 
    label: "Vale Refeição", 
    icon: Wallet, 
    color: "text-territory-brand",
    bgColor: "bg-territory-brand/10",
    borderColor: "border-territory-brand/20",
  },
  { 
    id: "vale-alimentacao", 
    label: "Vale Alimentação", 
    icon: Wallet, 
    color: "text-territory-brand",
    bgColor: "bg-territory-brand/10",
    borderColor: "border-territory-brand/20",
  },
] as const;

// Helper functions
const getPaymentMethodById = (id: string): PaymentMethod | undefined => {
  return PAYMENT_METHODS.find(m => m.id === id);
};

/**
 * Resolve o rotulo exibido de uma forma de pagamento gravada.
 *
 * `formas_pagamento` e uma lista ABERTA declarada pela empresa: o seletor
 * grava ids do catalogo, o criar/editar grava rotulos do catalogo e o
 * seletor aceita metodo personalizado em texto livre. Por isso o contrato
 * aqui NAO e o fail-closed do passageiro (onda29): canoniza o que e
 * provadamente do catalogo (por id ou por rotulo, sem caixa/espacos) e
 * preserva o texto declarado pela empresa; vazio vira "" (ausencia).
 */
export const getPaymentMethodLabel = (id: string): string => {
  const normalized = id.trim().toLowerCase();
  if (!normalized) return "";
  const byId = getPaymentMethodById(normalized);
  if (byId) return byId.label;
  const byLabel = PAYMENT_METHODS.find(
    (m) => m.label.toLowerCase() === normalized,
  );
  if (byLabel) return byLabel.label;
  return id.trim();
};
const resolveCatalogPaymentMethod = (entry: string): PaymentMethod | undefined => {
  const normalized = entry.trim().toLowerCase();
  if (!normalized) return undefined;
  return PAYMENT_METHODS.find(
    (m) => m.id.toLowerCase() === normalized || m.label.toLowerCase() === normalized,
  );
};

/**
 * Selecao normalizada de formas de pagamento (onda33). A selecao gravada
 * pode misturar ids do catalogo (seletor), rotulos (criar/editar grava
 * rotulos) e metodos personalizados em texto livre; comparar
 * `selected.includes(id)` exato fazia o metodo gravado como rotulo nao
 * aparecer marcado no seletor, o toggle adicionar o id AO LADO do rotulo
 * (duplicado) e o rotulo ser classificado como "personalizado".
 * Canoniza cada entrada provadamente do catalogo pro id, preserva o
 * metodo personalizado declarado (trim), deduplica (id e rotulo do mesmo
 * metodo viram um id so; personalizado deduplica pela forma normalizada)
 * e descarta vazio, na ordem de primeira aparicao. Mesmo contrato das
 * ondas 30/31/32 (lista aberta: canoniza o provado, preserva o declarado).
 */
export const normalizePaymentMethodSelection = (
  selected: readonly string[],
): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of selected) {
    const method = resolveCatalogPaymentMethod(entry);
    const canonical = method ? method.id : entry.trim();
    if (!canonical) continue;
    const key = method ? `id:${method.id}` : `text:${canonical.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(canonical);
  }
  return result;
};

export const isPaymentMethodSelected = (
  selected: readonly string[],
  methodId: string,
): boolean => normalizePaymentMethodSelection(selected).includes(methodId);

/**
 * Toggle sobre a selecao JA normalizada: desmarcar remove o id (nunca
 * deixa a variante/rotulo orfa) e marcar adiciona o id uma unica vez.
 */
export const togglePaymentMethodSelection = (
  selected: readonly string[],
  methodId: string,
): string[] => {
  const normalized = normalizePaymentMethodSelection(selected);
  return normalized.includes(methodId)
    ? normalized.filter((m) => m !== methodId)
    : [...normalized, methodId];
};
