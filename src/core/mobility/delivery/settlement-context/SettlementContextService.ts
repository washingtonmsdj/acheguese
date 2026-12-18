import { DELIVERY_MODE, type DeliveryMode } from "../delivery/types";
import { PAYMENT_MODE, type PaymentMode } from "../payment-context/types";
import { roundMoney } from "../order/money";
import type {
  OrderFinancialBreakdown,
  SettlementContext,
  SettlementPreviewInput,
} from "./types";

export class SettlementContextService {
  static calculateFinancialBreakdown(
    input: SettlementPreviewInput,
  ): OrderFinancialBreakdown {
    const itemsTotal = roundMoney(input.items_total ?? 0, "items_total");
    const deliveryFee = roundMoney(input.delivery_fee ?? 0, "delivery_fee");
    const discountTotal = roundMoney(input.discount_total ?? 0, "discount_total");
    const orderTotal = roundMoney(
      itemsTotal + deliveryFee - discountTotal,
      "order_total",
    );

    if (itemsTotal < 0 || deliveryFee < 0 || discountTotal < 0 || orderTotal < 0) {
      throw new Error("Breakdown financeiro invalido: valores nao podem ser negativos.");
    }

    const platformFee =
      input.platform_fee_amount !== undefined && input.platform_fee_amount !== null
        ? roundMoney(input.platform_fee_amount, "platform_fee_amount")
        : null;
    const courierAmount =
      input.courier_amount !== undefined && input.courier_amount !== null
        ? roundMoney(input.courier_amount, "courier_amount")
        : null;

    let merchantNet =
      input.merchant_net_amount !== undefined && input.merchant_net_amount !== null
        ? roundMoney(input.merchant_net_amount, "merchant_net_amount")
        : null;

    if (platformFee !== null && platformFee < 0) {
      throw new Error("Breakdown financeiro invalido: platform_fee_amount nao pode ser negativo.");
    }

    if (courierAmount !== null && courierAmount < 0) {
      throw new Error("Breakdown financeiro invalido: courier_amount nao pode ser negativo.");
    }

    if (merchantNet !== null && merchantNet < 0) {
      throw new Error("Breakdown financeiro invalido: merchant_net_amount nao pode ser negativo.");
    }

    if (merchantNet === null && (platformFee !== null || courierAmount !== null)) {
      merchantNet = roundMoney(
        orderTotal - (platformFee ?? 0) - (courierAmount ?? 0),
        "merchant_net_amount",
      );
    }

    if (merchantNet !== null && merchantNet > orderTotal) {
      throw new Error(
        "Breakdown financeiro invalido: merchant_net_amount nao pode superar order_total.",
      );
    }

    // Breakdown parcial também é fail-closed: mesmo sem um dos
    // componentes, as partes conhecidas nunca repartem mais do que o
    // order_total (resto não repartido é legítimo, excesso não é).
    if (
      merchantNet !== null &&
      roundMoney(
        merchantNet + (platformFee ?? 0) + (courierAmount ?? 0),
        "merchant_net_amount",
      ) > orderTotal
    ) {
      throw new Error(
        "Breakdown financeiro invalido: merchant_net_amount somado a platform_fee_amount/courier_amount conhecidos supera order_total.",
      );
    }

    if (
      merchantNet !== null &&
      platformFee !== null &&
      courierAmount !== null &&
      merchantNet !== roundMoney(orderTotal - platformFee - courierAmount, "merchant_net_amount")
    ) {
      throw new Error(
        "Breakdown financeiro invalido: merchant_net_amount inconsistente com order_total - platform_fee_amount - courier_amount.",
      );
    }

    if (merchantNet !== null && merchantNet < 0) {
      throw new Error(
        "Breakdown financeiro invalido: merchant_net_amount calculado ficou negativo.",
      );
    }

    return {
      items_total: itemsTotal,
      delivery_fee: deliveryFee,
      discount_total: discountTotal,
      order_total: orderTotal,
      platform_fee_amount: platformFee,
      merchant_net_amount: merchantNet,
      courier_amount: courierAmount,
    };
  }

  static buildSettlementContext(params: {
    payment_mode: PaymentMode;
    delivery_mode: DeliveryMode;
    breakdown: OrderFinancialBreakdown;
    commercial_policy?: SettlementContext["commercial_policy"];
  }): SettlementContext {
    const { payment_mode, delivery_mode, breakdown, commercial_policy = null } = params;

    const settlementExecutionEnabled = false;
    const settlementReason =
      payment_mode === PAYMENT_MODE.DIRECT_TO_MERCHANT &&
      delivery_mode === DELIVERY_MODE.MERCHANT_OWN_FLEET
        ? "Modo atual: pagamento direto ao merchant e frota propria. Settlement apenas preparado."
        : "Modo marketplace preparado, mas execucao de split/payout ainda nao habilitada.";

    return {
      payment_mode,
      delivery_mode,
      breakdown,
      settlement_execution_enabled: settlementExecutionEnabled,
      settlement_reason: settlementReason,
      commercial_policy,
    };
  }

  static assertSettlementExecutionEnabled(): never {
    throw new Error(
      "Execucao real de payout/split/settlement nao esta habilitada nesta fase.",
    );
  }
}
