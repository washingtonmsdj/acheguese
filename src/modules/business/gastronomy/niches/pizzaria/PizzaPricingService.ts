import type {
  PizzaDough,
  PizzaEdge,
  PizzaFlavor,
  PizzaFlavorSelection,
  PizzaPriceBreakdown,
  PizzaPriceRuleType,
  PizzaSize,
} from "./types";
import type { CartItemAddon } from "../../types/menu";
import { money } from "../../utils/currency";

/**
 * Onda 291A — fronteira de dinheiro da pizza, fail-closed.
 *
 * Antes, preco negativo/corrompido de tamanho/sabor/borda/addon entrava
 * no calculo e devolvia unit_price/line_total negativos (desconto
 * inventado; o carrinho clampava o subtotal a 0 = pizza gratis), regra
 * desconhecida caia em "highest_price", selecao vazia precificava so o
 * tamanho e fracao/quantidade invalidas distorciam o total. O caminho
 * comum (GastronomyCartService) ja recusava preco invalido; aqui e a
 * mesma prova. Zero explicito continua gratuito legitimo; ajuste de
 * massa negativo e desconto legitimo enquanto o unitario nao ficar
 * negativo (recusa, nunca clamp para gratis).
 */
function provenPrice(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Preço inválido no cardápio (${label}).`);
  }
  return money(value);
}

function provenAdjustment(value: number, label: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`Preço inválido no cardápio (${label}).`);
  }
  return money(value);
}

function provenQuantity(value: number | undefined, label: string): number {
  const quantity = value ?? 1;
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error(`Quantidade inválida (${label}).`);
  }
  return quantity;
}

function resolveSelectedFlavors(
  flavors: PizzaFlavor[],
  selection: PizzaFlavorSelection[],
): Array<PizzaFlavor & { fraction: number }> {
  if (!selection.length) {
    throw new Error("Selecione pelo menos um sabor de pizza.");
  }

  return selection.map((entry) => {
    const flavor = flavors.find((candidate) => candidate.id === entry.flavor_id);
    if (!flavor) {
      throw new Error(`Sabor de pizza não encontrado: ${entry.flavor_id}.`);
    }
    if (!Number.isFinite(entry.fraction) || entry.fraction <= 0 || entry.fraction > 1) {
      throw new Error(`Fração inválida do sabor ${flavor.name}.`);
    }

    return {
      ...flavor,
      base_price: provenPrice(flavor.base_price, flavor.name),
      fraction: entry.fraction,
    };
  });
}

function calculateFlavorPrice(params: {
  size: PizzaSize;
  flavors: Array<PizzaFlavor & { fraction: number }>;
  rule: PizzaPriceRuleType;
}): number {
  const { size, flavors, rule } = params;

  switch (rule) {
    case "highest_price":
      return money(Math.max(...flavors.map((flavor) => flavor.base_price)));
    case "average_price":
      return money(
        flavors.reduce((total, flavor) => total + flavor.base_price, 0) / flavors.length,
      );
    case "weighted_average":
      return money(
        flavors.reduce(
          (total, flavor) => total + flavor.base_price * flavor.fraction,
          0,
        ),
      );
    case "fixed_base_plus_flavors":
      return money(
        provenPrice(size.base_price, size.name) +
          flavors.reduce(
            (total, flavor) => total + flavor.base_price * flavor.fraction,
            0,
          ),
      );
    default:
      // Regra corrompida/desconhecida nao inventa "highest_price":
      // cobrar por uma regra que a loja nao configurou e sucesso falso.
      throw new Error(`Regra de preço de pizza inválida: ${String(rule)}.`);
  }
}

export class PizzaPricingService {
  static calculate(params: {
    size: PizzaSize;
    flavors: PizzaFlavor[];
    flavor_selection: PizzaFlavorSelection[];
    rule: PizzaPriceRuleType;
    edge?: PizzaEdge | null;
    dough?: PizzaDough | null;
    addons?: CartItemAddon[];
    quantity?: number;
  }): PizzaPriceBreakdown {
    const quantity = provenQuantity(params.quantity, "pizza");
    const selectedFlavors = resolveSelectedFlavors(
      params.flavors,
      params.flavor_selection,
    );
    const flavorPrice = calculateFlavorPrice({
      size: params.size,
      flavors: selectedFlavors,
      rule: params.rule,
    });
    const sizePrice =
      params.rule === "fixed_base_plus_flavors"
        ? 0
        : provenPrice(params.size.base_price, params.size.name);
    const doughPrice = params.dough
      ? provenAdjustment(params.dough.price_adjustment, params.dough.name)
      : 0;
    const edgePrice = params.edge ? provenPrice(params.edge.price, params.edge.name) : 0;
    const addonsTotal = money(
      (params.addons ?? []).reduce(
        (total, addon) =>
          total +
          provenPrice(addon.price, addon.name) *
            provenQuantity(addon.quantity, addon.name),
        0,
      ),
    );
    const unitPrice = money(sizePrice + flavorPrice + doughPrice + edgePrice);
    if (unitPrice < 0) {
      throw new Error("Preço inválido no cardápio (pizza com total negativo).");
    }

    return {
      size_price: money(sizePrice),
      flavor_price: money(flavorPrice),
      dough_price: money(doughPrice),
      edge_price: money(edgePrice),
      addons_total: addonsTotal,
      unit_price: unitPrice,
      line_total: money(unitPrice * quantity + addonsTotal),
    };
  }
}
