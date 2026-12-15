/**
 * Escrita de promocao de cardapio (`menu_promotions`) fail-closed.
 *
 * Estado encontrado (2026-12-14): nao havia writer nenhum no app —
 * os tipos Create/UpdateMenuPromotionInput existiam sem servico, sem
 * tela admin e sem validacao; a unica escrita possivel era direta na
 * API sob a policy "Owners manage own promotions" (FOR ALL). O banco
 * so garantia discount_value >= 0, nao-NaN e valid_until >
 * valid_from: percentual de 150%, desconto zero, buy_x_get_y
 * fracionario, titulo em branco e applicable_items apontando para
 * item de OUTRO negocio (array de UUID sem FK) gravavam crus — e a
 * leitura publica (getActiveMenuPromotions) exibia a promessa.
 *
 * Este modulo e o juiz unico da escrita, no mesmo dominio ja
 * fechado na leitura pelo patch de cupom/promocao:
 * - percentage: (0, 100], no maximo 2 casas;
 * - fixed_amount: > 0, no maximo 2 casas (DECIMAL(10,2) nao trunca
 *   em silencio um valor que o dono nao digitou);
 * - buy_x_get_y: inteiro >= 2;
 * - janela obrigatoria, parseavel, inicio < fim (sem teto de
 *   duracao inventado: vigencia longa e decisao comercial);
 * - titulo nao-vazio apos trim; descricao vazia vira null;
 * - applicable_scope + applicable_items (fase 2): 'all' = todos os
 *   itens (conjunto precisa estar vazio), 'selected' = somente os
 *   itens da juncao (vazio = nenhum item). Sem scope, criacao infere
 *   pelo conjunto; no update, esvaziar os itens MANTEM o scope atual
 *   (selected vazio nao vira 'all' por acidente) e voltar para 'all'
 *   exige scope='all' com applicable_items=[] explicitos. A posse
 *   dos itens e conferida no servico;
 * - rules: objeto JSON plano, sem chaves de prototipo;
 * - is_active: somente booleano; ausente na criacao nasce INATIVA
 *   (rascunho primeiro, ativacao explicita — o default true da
 *   tabela publicava no ato da criacao).
 *
 * Update parcial valida o estado MESCLADO com a linha existente:
 * trocar so discount_type de percentage/50 para buy_x_get_y sem
 * trocar o valor reprova, em vez de gravar combinacao invalida.
 * business_id e imutavel: promocao nao muda de negocio.
 */

import {
  MENU_PROMOTION_MAX_APPLICABLE_ITEMS,
  MENU_PROMOTION_MAX_DESCRIPTION_LENGTH,
  MENU_PROMOTION_MAX_RULES_JSON_LENGTH,
  MENU_PROMOTION_MAX_TITLE_LENGTH,
} from "../types/gastronomyMenu";
import type {
  CreateMenuPromotionInput,
  DiscountType,
  MenuPromotion,
  MenuPromotionApplicableScope,
  UpdateMenuPromotionInput,
} from "../types/gastronomyMenu";

export const MENU_PROMOTION_DISCOUNT_TYPES: readonly DiscountType[] = [
  "percentage",
  "fixed_amount",
  "buy_x_get_y",
];

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface NormalizedMenuPromotionWrite {
  business_id: string;
  title: string;
  description: string | null;
  discount_type: DiscountType;
  discount_value: number;
  rules: Record<string, unknown>;
  applicable_scope: MenuPromotionApplicableScope;
  applicable_items: string[];
  valid_from: string;
  valid_until: string;
  is_active: boolean;
}

export type MenuPromotionWriteResult =
  | { ok: true; value: NormalizedMenuPromotionWrite }
  | { ok: false; error: string };

export type MenuPromotionUpdatePatch = Omit<
  NormalizedMenuPromotionWrite,
  "business_id" | "applicable_items" | "applicable_scope"
>;

/**
 * Payload do UPDATE sem `business_id` (imutavel) e sem
 * applicable_items/scope (sincronizados pela juncao/escopo em
 * passos proprios). Campos explicitos em vez de destructure-omit:
 * nenhuma variavel morta para o lint apontar, e campo novo na
 * escrita normalizada so entra no update quando listado aqui.
 */
export function toMenuPromotionUpdatePatch(
  value: NormalizedMenuPromotionWrite,
): MenuPromotionUpdatePatch {
  return {
    title: value.title,
    description: value.description,
    discount_type: value.discount_type,
    discount_value: value.discount_value,
    rules: value.rules,
    valid_from: value.valid_from,
    valid_until: value.valid_until,
    is_active: value.is_active,
  };
}

function fail(error: string): MenuPromotionWriteResult {
  return { ok: false, error };
}

function hasAtMostTwoDecimals(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) <= 1e-9;
}

export function isValidMenuPromotionDiscount(
  type: unknown,
  value: unknown,
): type is DiscountType {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  switch (type) {
    case "percentage":
      return value > 0 && value <= 100 && hasAtMostTwoDecimals(value);
    case "fixed_amount":
      return value > 0 && hasAtMostTwoDecimals(value);
    case "buy_x_get_y":
      return Number.isInteger(value) && value >= 2;
    default:
      return false;
  }
}

function parseInstant(value: unknown): number | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const instant = Date.parse(value);
  return Number.isFinite(instant) ? instant : null;
}

function normalizeRules(
  rules: unknown,
): Record<string, unknown> | null {
  if (rules === undefined || rules === null) return {};
  if (typeof rules !== "object" || Array.isArray(rules)) return null;
  const record = rules as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") {
      return null;
    }
  }
  try {
    if (JSON.stringify(record).length > MENU_PROMOTION_MAX_RULES_JSON_LENGTH) return null;
  } catch {
    return null;
  }
  return record;
}

function normalizeApplicableItems(items: unknown): string[] | null {
  if (items === undefined || items === null) return [];
  if (!Array.isArray(items) || items.length > MENU_PROMOTION_MAX_APPLICABLE_ITEMS) {
    return null;
  }
  const unique = new Set<string>();
  for (const item of items) {
    if (typeof item !== "string" || !UUID_RE.test(item)) return null;
    unique.add(item.toLowerCase());
  }
  return [...unique];
}

function validateMerged(
  merged: Record<string, unknown>,
): MenuPromotionWriteResult {
  const businessId = merged.business_id;
  if (typeof businessId !== "string" || !UUID_RE.test(businessId)) {
    return fail("Promocao sem negocio valido.");
  }

  const title = typeof merged.title === "string" ? merged.title.trim() : "";
  if (title.length === 0 || title.length > MENU_PROMOTION_MAX_TITLE_LENGTH) {
    return fail("Titulo da promocao e obrigatorio (ate 160 caracteres).");
  }

  let description: string | null = null;
  if (merged.description !== undefined && merged.description !== null) {
    if (typeof merged.description !== "string") {
      return fail("Descricao da promocao invalida.");
    }
    const trimmed = merged.description.trim();
    if (trimmed.length > MENU_PROMOTION_MAX_DESCRIPTION_LENGTH) {
      return fail("Descricao da promocao longa demais (ate 1000 caracteres).");
    }
    description = trimmed.length === 0 ? null : trimmed;
  }

  if (!isValidMenuPromotionDiscount(merged.discount_type, merged.discount_value)) {
    return fail(
      "Desconto invalido: percentual entre 0 e 100, valor fixo maior que zero ou compre-X inteiro a partir de 2.",
    );
  }

  const validFrom = parseInstant(merged.valid_from);
  const validUntil = parseInstant(merged.valid_until);
  if (validFrom === null || validUntil === null || validFrom >= validUntil) {
    return fail("Vigencia da promocao invalida: inicio precisa ser antes do fim.");
  }

  const rules = normalizeRules(merged.rules);
  if (rules === null) return fail("Regras da promocao invalidas.");

  const applicableItems = normalizeApplicableItems(merged.applicable_items);
  if (applicableItems === null) {
    return fail("Itens aplicaveis da promocao invalidos.");
  }

  const rawScope = merged.applicable_scope;
  if (rawScope !== undefined && rawScope !== "all" && rawScope !== "selected") {
    return fail("Escopo de itens aplicaveis invalido.");
  }
  const applicableScope: MenuPromotionApplicableScope =
    (rawScope as MenuPromotionApplicableScope | undefined) ??
    (applicableItems.length > 0 ? "selected" : "all");
  if (applicableScope === "all" && applicableItems.length > 0) {
    return fail(
      "Promocao para todos os itens nao pode listar itens aplicaveis; use escopo selected ou limpe a lista.",
    );
  }

  if (
    merged.is_active !== undefined &&
    typeof merged.is_active !== "boolean"
  ) {
    return fail("Estado ativo da promocao precisa ser booleano.");
  }

  return {
    ok: true,
    value: {
      business_id: businessId.toLowerCase(),
      title,
      description,
      discount_type: merged.discount_type as DiscountType,
      discount_value: merged.discount_value as number,
      rules,
      applicable_scope: applicableScope,
      applicable_items: applicableItems,
      valid_from: new Date(validFrom).toISOString(),
      valid_until: new Date(validUntil).toISOString(),
      // Rascunho primeiro: sem is_active explicito, nasce inativa.
      is_active: merged.is_active === true,
    },
  };
}

export function normalizeCreateMenuPromotion(
  input: CreateMenuPromotionInput,
): MenuPromotionWriteResult {
  return validateMerged({ ...input });
}

export function normalizeUpdateMenuPromotion(
  existing: MenuPromotion,
  input: UpdateMenuPromotionInput,
): MenuPromotionWriteResult {
  if (
    input.business_id !== undefined &&
    input.business_id.toLowerCase() !== existing.business_id.toLowerCase()
  ) {
    return fail("Promocao nao pode mudar de negocio.");
  }
  const applicableScope =
    input.applicable_scope ??
    (input.applicable_items !== undefined &&
    input.applicable_items.length > 0
      ? "selected"
      : existing.applicable_scope);
  return validateMerged({
    title: existing.title,
    description: existing.description ?? null,
    discount_type: existing.discount_type,
    discount_value: existing.discount_value,
    rules: existing.rules,
    applicable_items: existing.applicable_items,
    valid_from: existing.valid_from,
    valid_until: existing.valid_until,
    is_active: existing.is_active,
    ...input,
    // business_id do input nunca sobrescreve o da linha, e o scope
    // resolvido vence um applicable_scope: undefined do spread.
    business_id: existing.business_id,
    applicable_scope: applicableScope,
  });
}
