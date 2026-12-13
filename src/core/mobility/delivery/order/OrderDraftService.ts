import type {
  CreateOrderItemInput,
  OrderItemAddonSnapshot,
  OrderItemSnapshot,
  OrderSourceContext,
} from "./types";
import { ORDER_SOURCE_TYPE } from "./types";
import { roundMoney } from "./money";
import { normalizeStructuredItem } from "./structuredItem";

// quantity e contagem de unidades (coluna INTEGER, edge exige inteiro
// 1..1000): fracionaria nao e arredondada em silencio, e recusada. Vale
// para o item e para cada addon do snapshot.
export const MAX_ORDER_ITEM_QUANTITY = 1_000;

function normalizeQuantity(value: number, field: string): number {
  if (
    !Number.isInteger(value) ||
    value <= 0 ||
    value > MAX_ORDER_ITEM_QUANTITY
  ) {
    throw new Error(
      `${field}: quantity deve ser inteiro entre 1 e ${MAX_ORDER_ITEM_QUANTITY}.`,
    );
  }
  return value;
}

function normalizeSnapshot(
  snapshot: OrderItemSnapshot | undefined,
  addonsTotal: number,
  unitPrice: number,
  quantity: number,
  lineTotal: number,
  itemIndex: number,
): OrderItemSnapshot {
  const addons = Array.isArray(snapshot?.addons)
    ? snapshot.addons.map((addon, addonIndex): OrderItemAddonSnapshot => {
        const field = `Item ${itemIndex + 1}: addon ${addonIndex + 1}`;
        const name = addon.name?.trim();
        if (!name) {
          throw new Error(`${field}: name e obrigatorio.`);
        }
        const quantity = normalizeQuantity(addon.quantity, field);
        const unitPrice = roundMoney(addon.unit_price, `${field}: unit_price`);
        const totalPrice = roundMoney(
          addon.total_price,
          `${field}: total_price`,
        );
        if (unitPrice < 0 || totalPrice < 0) {
          throw new Error(
            `${field}: unit_price e total_price nao podem ser negativos.`,
          );
        }
        if (totalPrice !== roundMoney(unitPrice * quantity, field)) {
          throw new Error(
            `${field}: total_price divergente de unit_price * quantity.`,
          );
        }
        return {
          addon_id: addon.addon_id ?? null,
          name,
          unit_price: unitPrice,
          quantity,
          total_price: totalPrice,
        };
      })
    : [];

  // Snapshot detalhado precisa fechar com o addons_total cobrado: sem
  // isto o recibo/cozinha mostrava addon nao cobrado (ou cobrava mais
  // que o detalhe). Snapshot vazio com addons_total > 0 segue valido
  // para origem business/service, que cobra extra generico sem detalhe.
  if (addons.length > 0) {
    const snapshotAddonsTotal = roundMoney(
      addons.reduce((total, addon) => total + addon.total_price, 0),
      `Item ${itemIndex + 1}: snapshot addons_total`,
    );
    if (snapshotAddonsTotal !== addonsTotal) {
      throw new Error(
        `Item ${itemIndex + 1}: soma dos addons do snapshot divergente de addons_total.`,
      );
    }
  }

  // unit_price cobrado e derivado: base_unit_price +
  // variant.price_adjustment (GastronomyOrderOriginAdapter). Snapshot
  // divergente fazia recibo/cozinha mostrar base/variante que nao fecha
  // com o cobrado. Ajuste pode ser negativo (variante mais barata);
  // base nao. Variante sem base nao tem como conferir: recusada.
  const baseUnitPrice =
    snapshot?.base_unit_price === undefined ||
    snapshot?.base_unit_price === null
      ? undefined
      : roundMoney(snapshot.base_unit_price, "snapshot.base_unit_price");
  if (baseUnitPrice !== undefined && baseUnitPrice < 0) {
    throw new Error(
      `Item ${itemIndex + 1}: snapshot.base_unit_price nao pode ser negativo.`,
    );
  }
  let variant: OrderItemSnapshot["variant"] = null;
  if (snapshot?.variant) {
    const variantName = snapshot.variant.name?.trim();
    if (!variantName) {
      throw new Error(
        `Item ${itemIndex + 1}: snapshot.variant.name e obrigatorio.`,
      );
    }
    if (baseUnitPrice === undefined) {
      throw new Error(
        `Item ${itemIndex + 1}: snapshot.base_unit_price e obrigatorio com variant.`,
      );
    }
    variant = {
      variant_id: snapshot.variant.variant_id ?? null,
      name: variantName,
      price_adjustment: roundMoney(
        snapshot.variant.price_adjustment,
        "snapshot.variant.price_adjustment",
      ),
    };
  }
  if (baseUnitPrice !== undefined) {
    const expectedUnitPrice = roundMoney(
      baseUnitPrice + (variant?.price_adjustment ?? 0),
      `Item ${itemIndex + 1}: snapshot unit_price`,
    );
    if (expectedUnitPrice !== unitPrice) {
      throw new Error(
        `Item ${itemIndex + 1}: base_unit_price + variant.price_adjustment divergente de unit_price.`,
      );
    }
  }

  return {
    base_unit_price: baseUnitPrice,
    image_url: snapshot?.image_url ?? null,
    variant,
    addons,
    special_instructions: snapshot?.special_instructions ?? null,
    description: snapshot?.description ?? null,
    structured_item: normalizeStructuredItem(
      snapshot?.structured_item,
      { quantity, unitPrice, addonsTotal, lineTotal },
      itemIndex,
    ),
  };
}

export class OrderDraftService {
  static normalizeSourceContext(
    sourceContext?: OrderSourceContext,
  ): Required<Omit<OrderSourceContext, "source_id" | "source_reference">> &
    Pick<OrderSourceContext, "source_id" | "source_reference"> {
    const normalizedSourceType =
      sourceContext?.source_type ?? ORDER_SOURCE_TYPE.MANUAL;
    const normalizedSourceId = sourceContext?.source_id?.trim() || null;
    const normalizedSourceReference =
      sourceContext?.source_reference?.trim() || null;

    if (normalizedSourceType !== ORDER_SOURCE_TYPE.MANUAL && !normalizedSourceId) {
      throw new Error(
        "source_id e obrigatorio quando source_type nao e manual.",
      );
    }

    return {
      source_type: normalizedSourceType,
      source_id: normalizedSourceId,
      source_reference: normalizedSourceReference,
      source_metadata: sourceContext?.source_metadata ?? {},
    };
  }

  static normalizeItems(items?: CreateOrderItemInput[]): CreateOrderItemInput[] {
    if (!items || items.length === 0) return [];

    return items.map((item, index) => {
      const name = item.name?.trim();
      if (!name) {
        throw new Error(`Item ${index + 1}: name e obrigatorio.`);
      }

      const quantity = normalizeQuantity(item.quantity, `Item ${index + 1}`);
      const unitPrice = roundMoney(item.unit_price, `Item ${index + 1}: unit_price`);
      const addonsTotal = roundMoney(
        item.addons_total ?? 0,
        `Item ${index + 1}: addons_total`,
      );
      const computedLineTotal = roundMoney(
        quantity * unitPrice + addonsTotal,
        `Item ${index + 1}: computed line_total`,
      );
      const lineTotal = roundMoney(
        item.line_total ?? computedLineTotal,
        `Item ${index + 1}: line_total`,
      );

      if (unitPrice < 0 || addonsTotal < 0 || lineTotal < 0) {
        throw new Error(
          `Item ${index + 1}: unit_price, addons_total e line_total nao podem ser negativos.`,
        );
      }

      if (lineTotal !== computedLineTotal) {
        throw new Error(
          `Item ${index + 1}: line_total divergente do calculo esperado.`,
        );
      }

      return {
        source_item_id: item.source_item_id?.trim() || undefined,
        sku: item.sku?.trim() || undefined,
        name,
        quantity,
        unit_price: unitPrice,
        addons_total: addonsTotal,
        line_total: lineTotal,
        notes: item.notes?.trim() || undefined,
        item_snapshot: normalizeSnapshot(
          item.item_snapshot,
          addonsTotal,
          unitPrice,
          quantity,
          lineTotal,
          index,
        ),
        metadata: item.metadata ?? {},
      };
    });
  }

  static calculateItemsTotal(items?: CreateOrderItemInput[]): number {
    return roundMoney(
      (items ?? []).reduce((total, item) => total + (item.line_total ?? 0), 0),
      "items_total",
    );
  }

  static assertItemsTotalMatchesFinancial(
    items: CreateOrderItemInput[] | undefined,
    itemsTotal: number,
  ): void {
    if (!items || items.length === 0) return;

    const normalizedItemsTotal = roundMoney(itemsTotal, "items_total");
    const calculatedItemsTotal = this.calculateItemsTotal(items);

    if (normalizedItemsTotal !== calculatedItemsTotal) {
      throw new Error(
        `items_total divergente do somatorio dos itens (${calculatedItemsTotal.toFixed(2)}).`,
      );
    }
  }
}
