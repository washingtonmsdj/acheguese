import type { Order } from "@/modules/business/gastronomy/services/OrderService";

export interface CustomerOrderHistoryRow {
  key: string;
  name: string;
  phone: string;
  totalOrders: number;
  totalSpent: number;
  lastOrderAt: string;
}

type HistoryOrder = Pick<
  Order,
  "customer_id" | "customer_name" | "customer_phone" | "status" | "total" | "created_at"
>;

/**
 * Histórico rápido de clientes da OrdersPage.
 *
 * Identidade é o `customer_id` (SSOT do pedido): agrupar por nome+telefone
 * fundia clientes distintos sem telefone (ou homônimos) num só e separava o
 * mesmo cliente quando o snapshot de nome/telefone mudava. Nome+telefone só
 * é chave de reserva para pedido sem `customer_id` provado.
 *
 * Pedido cancelado conta como pedido feito, mas nunca como valor gasto:
 * somá-lo inflava o total exibido à loja com dinheiro que não entrou.
 * Nome/telefone exibidos são os do pedido mais recente do cliente.
 */
export function buildCustomerOrderHistory(
  orders: readonly HistoryOrder[],
): CustomerOrderHistoryRow[] {
  const byCustomer = new Map<string, CustomerOrderHistoryRow>();

  for (const order of orders) {
    const name = order.customer_name?.trim() || "Cliente não informado";
    const phone = order.customer_phone?.trim() || "Não informado";
    const key = order.customer_id
      ? `customer:${order.customer_id}`
      : `guest:${name}:${phone}`;
    const spent = order.status === "cancelled" ? 0 : order.total;
    const existing = byCustomer.get(key);

    if (!existing) {
      byCustomer.set(key, {
        key,
        name,
        phone,
        totalOrders: 1,
        totalSpent: spent,
        lastOrderAt: order.created_at,
      });
      continue;
    }

    existing.totalOrders += 1;
    existing.totalSpent += spent;
    if (new Date(order.created_at) > new Date(existing.lastOrderAt)) {
      existing.lastOrderAt = order.created_at;
      existing.name = name;
      existing.phone = phone;
    }
  }

  return Array.from(byCustomer.values()).sort(
    (a, b) => b.totalOrders - a.totalOrders,
  );
}
