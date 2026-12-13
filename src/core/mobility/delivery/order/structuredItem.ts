import { roundMoney } from "./money";

// structured_item (pizza) e o detalhe que cozinha/recibo leem: kind
// desconhecido ou snapshot/price_breakdown divergente do cobrado
// (unit_price, quantity, addons_total, line_total e componentes)
// era gravado cru. Regra espelhada na edge delivery-rpc, no RPC
// delivery_create_order e na CHECK de public.order_items.
const PIZZA_PRICE_RULES = new Set([
  "highest_price",
  "average_price",
  "weighted_average",
  "fixed_base_plus_flavors",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function structuredMoney(
  value: unknown,
  field: string,
  allowNegative = false,
): number {
  if (typeof value !== "number") {
    throw new Error(`${field} deve ser numero.`);
  }
  const amount = roundMoney(value, field);
  if (!allowNegative && amount < 0) {
    throw new Error(`${field} nao pode ser negativo.`);
  }
  return amount;
}

function structuredText(value: unknown, field: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new Error(`${field} e obrigatorio.`);
  return text;
}

export interface StructuredItemCharged {
  quantity: number;
  unitPrice: number;
  addonsTotal: number;
  lineTotal: number;
}

export function normalizeStructuredItem(
  value: unknown,
  item: StructuredItemCharged,
  itemIndex: number,
): unknown {
  if (value === undefined || value === null) return null;
  const field = `Item ${itemIndex + 1}: structured_item`;
  if (!isRecord(value) || value.kind !== "pizza") {
    throw new Error(`${field}.kind deve ser "pizza".`);
  }
  const snapshot = value.snapshot;
  const breakdown = value.price_breakdown;
  if (!isRecord(snapshot) || !isRecord(breakdown)) {
    throw new Error(`${field}.snapshot e price_breakdown sao obrigatorios.`);
  }
  if (snapshot.niche_key !== "pizza") {
    throw new Error(`${field}.snapshot.niche_key deve ser "pizza".`);
  }
  structuredText(snapshot.item_name, `${field}.snapshot.item_name`);
  const priceRule = snapshot.price_rule;
  if (typeof priceRule !== "string" || !PIZZA_PRICE_RULES.has(priceRule)) {
    throw new Error(`${field}.snapshot.price_rule invalida.`);
  }
  if (!isRecord(snapshot.size)) {
    throw new Error(`${field}.snapshot.size e obrigatorio.`);
  }
  structuredText(snapshot.size.name, `${field}.snapshot.size.name`);
  const sizeBasePrice = structuredMoney(
    snapshot.size.base_price,
    `${field}.snapshot.size.base_price`,
  );
  const maxFlavors = snapshot.size.max_flavors;
  if (!Number.isInteger(maxFlavors) || (maxFlavors as number) < 1) {
    throw new Error(`${field}.snapshot.size.max_flavors invalido.`);
  }
  if (
    !Array.isArray(snapshot.flavors) ||
    snapshot.flavors.length < 1 ||
    snapshot.flavors.length > (maxFlavors as number) ||
    snapshot.flavor_count !== snapshot.flavors.length
  ) {
    throw new Error(`${field}.snapshot.flavors/flavor_count divergente.`);
  }
  let fractionTotal = 0;
  const flavorPrices: number[] = [];
  let weightedFlavorTotal = 0;
  snapshot.flavors.forEach((rawFlavor: unknown, flavorIndex: number) => {
    if (!isRecord(rawFlavor)) {
      throw new Error(`${field}.snapshot.flavors[${flavorIndex}] invalido.`);
    }
    structuredText(
      rawFlavor.name,
      `${field}.snapshot.flavors[${flavorIndex}].name`,
    );
    const fraction = rawFlavor.fraction;
    if (
      typeof fraction !== "number" ||
      !Number.isFinite(fraction) ||
      fraction <= 0 ||
      fraction > 1
    ) {
      throw new Error(
        `${field}.snapshot.flavors[${flavorIndex}].fraction invalida.`,
      );
    }
    fractionTotal += fraction;
    const price = structuredMoney(
      rawFlavor.unit_price_at_purchase,
      `${field}.snapshot.flavors[${flavorIndex}].unit_price_at_purchase`,
    );
    flavorPrices.push(price);
    weightedFlavorTotal += price * fraction;
  });
  if (Math.abs(fractionTotal - 1) > 0.001) {
    throw new Error(`${field}.snapshot.flavors fracoes devem somar 1.`);
  }
  const expectedFlavorPrice = roundMoney(
    priceRule === "highest_price"
      ? Math.max(...flavorPrices)
      : priceRule === "average_price"
        ? flavorPrices.reduce((total, price) => total + price, 0) /
          flavorPrices.length
        : priceRule === "fixed_base_plus_flavors"
          ? sizeBasePrice + weightedFlavorTotal
          : weightedFlavorTotal,
    `${field}.snapshot.flavor_unit_price`,
  );
  const flavorUnitPrice = structuredMoney(
    snapshot.flavor_unit_price,
    `${field}.snapshot.flavor_unit_price`,
  );
  if (flavorUnitPrice !== expectedFlavorPrice) {
    throw new Error(
      `${field}.snapshot.flavor_unit_price divergente da regra de preco.`,
    );
  }
  let edgePrice = 0;
  if (snapshot.edge !== null && snapshot.edge !== undefined) {
    if (!isRecord(snapshot.edge)) {
      throw new Error(`${field}.snapshot.edge invalido.`);
    }
    structuredText(snapshot.edge.name, `${field}.snapshot.edge.name`);
    edgePrice = structuredMoney(
      snapshot.edge.price,
      `${field}.snapshot.edge.price`,
    );
  }
  let doughPrice = 0;
  if (snapshot.dough !== null && snapshot.dough !== undefined) {
    if (!isRecord(snapshot.dough)) {
      throw new Error(`${field}.snapshot.dough invalido.`);
    }
    structuredText(snapshot.dough.name, `${field}.snapshot.dough.name`);
    doughPrice = structuredMoney(
      snapshot.dough.price_adjustment,
      `${field}.snapshot.dough.price_adjustment`,
      true,
    );
  }
  if (!Array.isArray(snapshot.addons) || snapshot.addons.length > 100) {
    throw new Error(`${field}.snapshot.addons deve ser array.`);
  }
  let structuredAddonsRawTotal = 0;
  snapshot.addons.forEach((rawAddon: unknown, addonIndex: number) => {
    if (!isRecord(rawAddon)) {
      throw new Error(`${field}.snapshot.addons[${addonIndex}] invalido.`);
    }
    structuredText(rawAddon.name, `${field}.snapshot.addons[${addonIndex}].name`);
    const quantity = rawAddon.quantity;
    if (
      !Number.isInteger(quantity) ||
      (quantity as number) <= 0 ||
      (quantity as number) > 1_000
    ) {
      throw new Error(
        `${field}.snapshot.addons[${addonIndex}]: quantity deve ser inteiro entre 1 e 1000.`,
      );
    }
    const price = structuredMoney(
      rawAddon.price,
      `${field}.snapshot.addons[${addonIndex}].price`,
    );
    structuredAddonsRawTotal += price * (quantity as number);
  });
  const structuredAddonsTotal = roundMoney(
    structuredAddonsRawTotal,
    `${field}.snapshot.addons_total`,
  );
  if (structuredAddonsTotal !== item.addonsTotal) {
    throw new Error(`${field}.snapshot.addons divergente de addons_total.`);
  }
  const sizePrice = structuredMoney(
    breakdown.size_price,
    `${field}.price_breakdown.size_price`,
  );
  const flavorPrice = structuredMoney(
    breakdown.flavor_price,
    `${field}.price_breakdown.flavor_price`,
  );
  const breakdownDoughPrice = structuredMoney(
    breakdown.dough_price,
    `${field}.price_breakdown.dough_price`,
    true,
  );
  const breakdownEdgePrice = structuredMoney(
    breakdown.edge_price,
    `${field}.price_breakdown.edge_price`,
  );
  const breakdownAddonsTotal = structuredMoney(
    breakdown.addons_total,
    `${field}.price_breakdown.addons_total`,
  );
  const breakdownUnitPrice = structuredMoney(
    breakdown.unit_price,
    `${field}.price_breakdown.unit_price`,
  );
  const breakdownLineTotal = structuredMoney(
    breakdown.line_total,
    `${field}.price_breakdown.line_total`,
  );
  const snapshotUnitPrice = structuredMoney(
    snapshot.unit_price,
    `${field}.snapshot.unit_price`,
  );
  const snapshotLineTotal = structuredMoney(
    snapshot.line_total,
    `${field}.snapshot.line_total`,
  );
  const expectedSizePrice =
    priceRule === "fixed_base_plus_flavors" ? 0 : sizeBasePrice;
  if (
    snapshot.quantity !== item.quantity ||
    snapshotUnitPrice !== item.unitPrice ||
    snapshotLineTotal !== item.lineTotal ||
    breakdownUnitPrice !== item.unitPrice ||
    breakdownLineTotal !== item.lineTotal ||
    breakdownAddonsTotal !== item.addonsTotal ||
    flavorPrice !== flavorUnitPrice ||
    breakdownEdgePrice !== edgePrice ||
    breakdownDoughPrice !== doughPrice ||
    sizePrice !== expectedSizePrice ||
    roundMoney(
      sizePrice + flavorPrice + breakdownDoughPrice + breakdownEdgePrice,
    ) !== item.unitPrice
  ) {
    throw new Error(
      `${field} divergente de unit_price/quantity/addons_total/line_total.`,
    );
  }
  return value;
}
