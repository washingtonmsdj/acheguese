import { formatBrl, resolveProductPrice } from "@/shared/utils/currency";
import type { Product } from "@/modules/business/company/sections/types";

/**
 * Preço exibido na grade "Produtos e serviços" do detalhe público.
 * Delega ao juiz único `resolveProductPrice` (SSOT com catálogo e
 * ProductCard): promocional só vale com desconto provado ou como único
 * preço provado; nenhum preço provado vira "Consultar preço" e zero
 * provado é R$ 0,00 — nunca valor inventado nem RangeError.
 */
export function resolveDetailProductPriceLabel(
  product: Pick<Product, "price" | "promotional_price">,
): string {
  const { displayPrice } = resolveProductPrice(
    product.price,
    product.promotional_price,
  );
  return displayPrice === null ? "Consultar preço" : formatBrl(displayPrice);
}
