/**
 * checkoutRecheck - revalidacao do carrinho contra dados frescos antes
 * de enviar o pedido (onda 278, residuo da onda 277 gastro-estoque).
 *
 * O carrinho guarda snapshot (nome/preco) do momento em que o item foi
 * adicionado. Sem recheck, item pausado/esgotado ou preco alterado
 * depois disso era pedido pelo snapshot velho. Aqui o cliente bloqueia
 * com mensagem honesta antes de criar o pedido; o recheck autoritativo
 * no servidor (RPC/Edge) segue como bloqueio registrado, fora desta
 * lane (sem migration/Edge/SQL).
 *
 * Juiz puro: quem busca os dados frescos e o GastronomyCheckoutService
 * (getMenuItem/getGastronomyBusiness do read model existente). Este
 * modulo so decide, para ser testavel sem rede.
 */
import { OpeningHoursService } from "@/core/business/services/OpeningHoursService";
import type { Cart } from "../types/menu";
import type { GastronomyBusiness } from "../types/gastronomy";
import type { MenuItemWithRelations } from "../types/menu";
import { formatBrl, money } from "../utils/currency";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Estoque controlado vive em `metadata.stock_quantity` (onda 277).
 * Ausente/null = sem controle. Presente mas nao provado (negativo,
 * fracionario, texto) = nao vendavel, nunca estoque fingido.
 */
function declaredStock(item: MenuItemWithRelations): unknown {
  return asRecord(item.metadata).stock_quantity;
}

function assertFreshItemMatchesCartLine(
  cart: Cart,
  freshById: ReadonlyMap<string, MenuItemWithRelations | null>,
): void {
  // Quantidade total por item: duas linhas do mesmo item somam no estoque.
  const quantityByItem = new Map<string, number>();
  for (const line of cart.items) {
    quantityByItem.set(
      line.item_id,
      (quantityByItem.get(line.item_id) ?? 0) + line.quantity,
    );
  }

  for (const line of cart.items) {
    const fresh = freshById.get(line.item_id) ?? null;

    if (!fresh) {
      // getMenuItem so retorna item disponivel: null = pausado, removido
      // ou leitura falhou. Nao inventar o motivo; bloquear e pedir revisao.
      throw new Error(
        `Não foi possível confirmar a disponibilidade de "${line.name}" agora. ` +
          "Ele pode ter sido pausado ou removido do cardápio. " +
          "Remova o item ou tente novamente em instantes.",
      );
    }

    if (fresh.is_available !== true) {
      throw new Error(
        `"${line.name}" não está mais disponível neste estabelecimento. ` +
          "Remova o item do carrinho para continuar.",
      );
    }

    const stock = declaredStock(fresh);
    if (stock !== undefined && stock !== null) {
      const requested = quantityByItem.get(line.item_id) ?? line.quantity;
      if (
        typeof stock !== "number" ||
        !Number.isInteger(stock) ||
        stock < requested
      ) {
        const remaining =
          typeof stock === "number" && Number.isInteger(stock) && stock > 0
            ? ` Restam ${stock} unidade(s).`
            : "";
        throw new Error(
          `"${line.name}" está esgotado ou sem estoque suficiente para a quantidade pedida.${remaining} ` +
            "Ajuste a quantidade ou remova o item do carrinho.",
        );
      }
    }

    if (
      !Number.isFinite(fresh.base_price) ||
      money(fresh.base_price) !== money(line.base_price)
    ) {
      throw new Error(
        `O preço de "${line.name}" mudou de ${formatBrl(line.base_price)} ` +
          `para ${
            Number.isFinite(fresh.base_price)
              ? formatBrl(fresh.base_price)
              : "um valor indisponível"
          }. ` +
          "Revise o carrinho com o novo preço antes de enviar o pedido.",
      );
    }

    if (line.variant) {
      const freshVariant = (fresh.variants ?? []).find(
        (variant) => variant.id === line.variant?.variant_id,
      );
      if (!freshVariant || freshVariant.is_available !== true) {
        throw new Error(
          `A opção "${line.variant.name}" de "${line.name}" não está mais disponível. ` +
            "Remova o item e adicione novamente para continuar.",
        );
      }
      if (
        !Number.isFinite(freshVariant.price_adjustment) ||
        money(freshVariant.price_adjustment) !==
          money(line.variant.price_adjustment)
      ) {
        throw new Error(
          `O preço da opção "${line.variant.name}" de "${line.name}" mudou. ` +
            "Revise o carrinho antes de enviar o pedido.",
        );
      }
    }

    for (const addon of line.addons) {
      const freshAddon = (fresh.addons ?? []).find(
        (candidate) => candidate.id === addon.addon_id,
      );
      if (!freshAddon || freshAddon.is_available !== true) {
        throw new Error(
          `O adicional "${addon.name}" de "${line.name}" não está mais disponível. ` +
            "Remova o item e adicione novamente para continuar.",
        );
      }
      if (addon.quantity > freshAddon.max_quantity) {
        throw new Error(
          `A quantidade do adicional "${addon.name}" de "${line.name}" ` +
            `passou do limite atual (${freshAddon.max_quantity}). ` +
            "Ajuste o item antes de enviar o pedido.",
        );
      }
      if (
        !Number.isFinite(freshAddon.price) ||
        money(freshAddon.price) !== money(addon.price)
      ) {
        throw new Error(
          `O preço do adicional "${addon.name}" de "${line.name}" mudou de ` +
            `${formatBrl(addon.price)} para ${formatBrl(freshAddon.price)}. ` +
            "Revise o carrinho antes de enviar o pedido.",
        );
      }
    }
  }
}

const DAY_KEYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

/**
 * Normaliza o horario fresco para o shape do OpeningHoursService.
 * Aceita `{ schedules: {...} }` e o mapa por dia do BusinessHours
 * (`{ monday: { open, close, closed? } }`). Sem nenhum dia provado,
 * retorna null: horario nao informado nao vira "fechado" inventado
 * (o bloqueio autoritativo de horario e do servidor, registrado).
 */
function provenSchedules(
  business: GastronomyBusiness,
): Record<string, { open: string; close: string }> | null {
  const raw = asRecord(business.horario_funcionamento);
  const source = asRecord(raw.schedules);
  const candidate = Object.keys(source).length ? source : raw;

  const schedules: Record<string, { open: string; close: string }> = {};
  for (const day of DAY_KEYS) {
    const entry = asRecord(candidate[day]);
    if (
      entry.closed !== true &&
      typeof entry.open === "string" &&
      typeof entry.close === "string" &&
      entry.open &&
      entry.close
    ) {
      schedules[day] = { open: entry.open, close: entry.close };
    }
  }
  return Object.keys(schedules).length ? schedules : null;
}

function assertFreshBusinessOpen(business: GastronomyBusiness | null): void {
  if (!business) {
    throw new Error(
      "Não foi possível confirmar que o estabelecimento está ativo agora. " +
        "Tente novamente em instantes.",
    );
  }

  const schedules = provenSchedules(business);
  if (!schedules) return;

  const status = OpeningHoursService.calculateStatus({ schedules });
  if (!status.is_open) {
    throw new Error(
      `O estabelecimento está fechado agora (${status.status_text}). ` +
        "Envie o pedido quando ele estiver aberto.",
    );
  }
}

/**
 * Recheck completo pre-envio: negocio fresco aberto (quando o horario
 * e provado) e cada linha do carrinho vendavel pelo preco do snapshot.
 * Lanca Error com mensagem honesta para o cliente; nao muta o carrinho
 * nem cobra preco novo silenciosamente.
 */
export function assertCheckoutRecheck(params: {
  cart: Cart;
  freshBusiness: GastronomyBusiness | null;
  freshItemsById: ReadonlyMap<string, MenuItemWithRelations | null>;
}): void {
  assertFreshBusinessOpen(params.freshBusiness);
  assertFreshItemMatchesCartLine(params.cart, params.freshItemsById);
}
