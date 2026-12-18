/**
 * menuItemAvailability - SSOT de vendabilidade do item do cardapio.
 *
 * Regra unica (ondas 277/281): estoque controlado em 0 = ESGOTADO e
 * nao vendavel, mesmo que `is_available` esteja true (linha legada ou
 * edicao que zerou o estoque sem pausar). Antes o cliente (carrinho,
 * pizza, checkout) so olhava `is_available` e deixava adicionar/pedir
 * item sem estoque; o checkout nem relia o item.
 *
 * O estoque nao tem coluna: vive em `metadata.stock_quantity`
 * (shape cliente/read model) e e exposto como `stock_quantity` no
 * shape admin (MenuService.mapMenuItem). Este juiz aceita os dois.
 *
 * Sem controle (ausente/null) nao e esgotado. Estoque presente mas
 * nao provado (negativo, fracionario, NaN, texto) e fail-closed.
 */

export interface MenuItemAvailabilityInput {
  is_available?: boolean | null;
  /** Shape admin (MenuService.MenuItem). */
  stock_quantity?: unknown;
  /** Shape cliente/read model: estoque em metadata.stock_quantity. */
  metadata?: unknown;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Estoque bruto declarado; `undefined`/`null` = sem controle. */
export function getDeclaredMenuItemStock(
  item: MenuItemAvailabilityInput,
): unknown {
  if (item.stock_quantity !== undefined) return item.stock_quantity;
  return asRecord(item.metadata).stock_quantity;
}

/**
 * Estoque provado: inteiro >= 0 quando controlado, `null` quando sem
 * controle, `undefined` quando declarado mas invalido (fail-closed).
 */
export function getProvenMenuItemStock(
  item: MenuItemAvailabilityInput,
): number | null | undefined {
  const stock = getDeclaredMenuItemStock(item);
  if (stock === undefined || stock === null) return null;
  return typeof stock === 'number' && Number.isInteger(stock) && stock >= 0
    ? stock
    : undefined;
}

/** Esgotado: estoque controlado e nao provado como inteiro > 0. */
export function isMenuItemSoldOut(item: MenuItemAvailabilityInput): boolean {
  const stock = getProvenMenuItemStock(item);
  return stock === undefined || stock === 0;
}

/** Vendavel = disponivel E nao esgotado. Unico juiz p/ cliente/admin. */
export function isMenuItemSellable(item: MenuItemAvailabilityInput): boolean {
  return item.is_available === true && !isMenuItemSoldOut(item);
}

export type MenuItemAvailabilityStatus = 'sellable' | 'paused' | 'soldOut';

export function resolveMenuItemAvailabilityStatus(
  item: MenuItemAvailabilityInput,
): MenuItemAvailabilityStatus {
  if (isMenuItemSoldOut(item)) return 'soldOut';
  return item.is_available === true ? 'sellable' : 'paused';
}

/**
 * Mensagem honesta se `quantity` nao cabe no estoque do item, senao
 * null. Sem controle nao limita; estoque invalido/0 reprova tudo.
 */
export function menuItemStockRejection(
  item: MenuItemAvailabilityInput & { name?: string },
  quantity: number,
): string | null {
  const stock = getProvenMenuItemStock(item);
  if (stock === null) return null;
  const label = item.name ? `"${item.name}"` : 'Este item';
  if (stock === undefined || stock === 0) {
    return `${label} está esgotado e não pode ser pedido.`;
  }
  if (quantity > stock) {
    return `Estoque insuficiente de ${label}: restam ${stock} unidade(s). Ajuste a quantidade.`;
  }
  return null;
}

export interface CartStockLine {
  item_id: string;
  name: string;
  quantity: number;
}

/**
 * Recheck de checkout (fail-closed): compara o carrinho (quantidade
 * agregada por item) com os itens relidos na hora do pedido.
 * Item ausente na releitura (pausado/esgotado/removido/erro de
 * leitura) reprova: sem prova de vendabilidade nao cria pedido.
 * Retorna a mensagem honesta do primeiro problema, ou null.
 */
export function cartStockRecheckRejection(
  lines: CartStockLine[],
  freshById: ReadonlyMap<string, MenuItemAvailabilityInput | null>,
): string | null {
  const wanted = new Map<string, { name: string; quantity: number }>();
  for (const line of lines) {
    const entry = wanted.get(line.item_id) ?? { name: line.name, quantity: 0 };
    entry.quantity += line.quantity;
    wanted.set(line.item_id, entry);
  }

  for (const [itemId, entry] of wanted) {
    const fresh = freshById.get(itemId);
    if (!fresh || fresh.is_available !== true) {
      return `"${entry.name}" não está mais disponível (pausado ou esgotado). Remova o item do carrinho para continuar.`;
    }
    const rejection = menuItemStockRejection(
      { ...fresh, name: entry.name },
      entry.quantity,
    );
    if (rejection) return rejection;
  }
  return null;
}
