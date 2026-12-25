import type {
  PizzaDough,
  PizzaEdge,
  PizzaFlavor,
  PizzaFlavorSelection,
  PizzaSize,
  PizzaValidationResult,
} from "./types";

/**
 * Onda 291A: preco corrompido no catalogo invalida a montagem aqui, na
 * mesma prova do PizzaPricingService — assim o preview (gateado por
 * is_valid) nunca precifica negativo nem lanca no render, e o builder
 * recusa com erro honesto. Fracao NaN tambem invalida: comparacoes com
 * NaN sao sempre falsas, entao sem Number.isFinite ela "passava".
 */
function isProvenPrice(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function sumFractions(selection: PizzaFlavorSelection[]): number {
  return Number(selection.reduce((total, entry) => total + entry.fraction, 0).toFixed(4));
}

export class PizzaValidationService {
  static validateBuild(params: {
    size?: PizzaSize | null;
    flavors: PizzaFlavor[];
    flavor_selection: PizzaFlavorSelection[];
    edge?: PizzaEdge | null;
    dough?: PizzaDough | null;
  }): PizzaValidationResult {
    const errors: string[] = [];
    const { size, flavor_selection: selection } = params;

    if (!size) {
      errors.push("Selecione um tamanho de pizza.");
    } else if (!size.is_available) {
      errors.push(`Tamanho indisponível: ${size.name}.`);
    } else if (!isProvenPrice(size.base_price)) {
      errors.push(`Preço inválido no cardápio (${size.name}).`);
    }

    if (!selection.length) {
      errors.push("Selecione pelo menos um sabor.");
    }

    if (size && selection.length > size.max_flavors) {
      errors.push(
        `${size.name} permite no máximo ${size.max_flavors} sabor(es).`,
      );
    }

    const uniqueFlavorIds = new Set(selection.map((entry) => entry.flavor_id));
    if (uniqueFlavorIds.size !== selection.length) {
      errors.push("Não repita o mesmo sabor na mesma pizza.");
    }

    const fractionTotal = sumFractions(selection);
    if (selection.length > 0 && Math.abs(fractionTotal - 1) > 0.001) {
      errors.push("As frações dos sabores devem somar 1 pizza inteira.");
    }

    for (const entry of selection) {
      if (!Number.isFinite(entry.fraction) || entry.fraction <= 0 || entry.fraction > 1) {
        errors.push("Cada sabor precisa ter fração maior que zero e menor ou igual a 1.");
      }

      const flavor = params.flavors.find((candidate) => candidate.id === entry.flavor_id);
      if (!flavor) {
        errors.push(`Sabor de pizza não encontrado: ${entry.flavor_id}.`);
      } else if (!flavor.is_available) {
        errors.push(`Sabor indisponível: ${flavor.name}.`);
      } else if (!isProvenPrice(flavor.base_price)) {
        errors.push(`Preço inválido no cardápio (${flavor.name}).`);
      }
    }

    if (params.edge && !params.edge.is_available) {
      errors.push(`Borda indisponível: ${params.edge.name}.`);
    } else if (params.edge && !isProvenPrice(params.edge.price)) {
      errors.push(`Preço inválido no cardápio (${params.edge.name}).`);
    }

    if (params.dough && !params.dough.is_available) {
      errors.push(`Massa indisponível: ${params.dough.name}.`);
    } else if (params.dough && !Number.isFinite(params.dough.price_adjustment)) {
      errors.push(`Preço inválido no cardápio (${params.dough.name}).`);
    }

    return {
      is_valid: errors.length === 0,
      errors,
    };
  }
}
