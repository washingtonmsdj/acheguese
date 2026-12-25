/**
 * Módulo vertical: delivery
 *
 * Mantém fluxo de negócio de pedidos/preparo/retirada/entrega fora de core.
 */

export * from "./constants/queryKeys";

export * from "@/core/mobility/delivery/incidents/types";

export * from "@/core/mobility/delivery/order/types";
export * from "@/core/mobility/delivery/services/OrderDeliverySSOTService";
export * from "./hooks/useOrderDelivery";

// Explicit re-exports for commonly used types
export type {
  OrderRecord,
  OrderItemRecord,
  CreateOrderInput,
  OrderOperationResult,
} from "@/core/mobility/delivery/order/types";
