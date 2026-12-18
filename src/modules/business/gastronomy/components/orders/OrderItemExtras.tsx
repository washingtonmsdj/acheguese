/**
 * OrderItemExtras - variação e adicionais cobrados de um item do pedido.
 *
 * O total da linha (line_total) já inclui os adicionais; sem esta lista a
 * cozinha prepara sem ver o que foi pedido e o total exibido fica sem
 * explicação. SSOT único para detalhes do pedido e tracking.
 *
 * Preço/quantidade do adicional só aparecem quando provados no snapshot
 * (mapOrderItemAddon devolve null sem prova): ausência declarada pelo nome
 * sozinho, nunca zero nem quantidade fingidos.
 */

import { roundBrlAmount } from "@/shared/utils/currency";
import type { OrderItem, OrderItemAddon } from "../../services/OrderService";
import { formatBrl } from "../../utils/currency";

type OrderItemWithExtras = Pick<OrderItem, "variation_name"> & {
  addons?: OrderItemAddon[] | null;
};

function addonLine(addon: OrderItemAddon): string {
  const proven =
    addon.addon_price !== null &&
    addon.quantity !== null &&
    Number.isInteger(addon.quantity) &&
    addon.quantity >= 1;
  if (!proven) return `+ ${addon.addon_name}`;
  const total = roundBrlAmount(addon.addon_price * addon.quantity);
  return `+ ${addon.quantity} × ${addon.addon_name} — ${formatBrl(total)}`;
}

export function OrderItemExtras({
  item,
  className = "mt-0.5 space-y-0.5 text-xs text-muted-foreground",
}: {
  item: OrderItemWithExtras;
  className?: string;
}) {
  const addons = item.addons ?? [];
  if (!item.variation_name && addons.length === 0) return null;

  return (
    <ul className={className}>
      {item.variation_name ? <li>{item.variation_name}</li> : null}
      {addons.map((addon) => (
        <li key={addon.id} className="break-words">
          {addonLine(addon)}
        </li>
      ))}
    </ul>
  );
}
