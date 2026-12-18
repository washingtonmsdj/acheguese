/**
 * Juiz dos valores do DeliveryAreaForm (gestor, onda 290A).
 *
 * Antes o form convertia com `parseFloat(...) || 0` / `parseInt(...) || 30`:
 * limpar a taxa gravava entrega gratis (R$ 0 fingido), limpar o tempo
 * gravava 30 min inventados, pedido minimo invalido virava NaN rumo ao
 * banco e editar area com pedido minimo 0 apagava o minimo (0 virava
 * vazio). Ausencia nao e zero: campo obrigatorio vazio/invalido bloqueia
 * com erro; zero so vale quando digitado (entrega gratis intencional).
 * Dinheiro julgado pelo SSOT parseMenuPrice (finito, >= 0, <= 2 casas).
 */

import { parseMenuPrice } from "@/core/business/services/menuMoney";
import type { DeliveryArea } from "@/core/business/services/GastronomyDeliveryAreaService";

export interface DeliveryAreaFormFields {
  name: string;
  description: string;
  delivery_fee: string;
  minimum_order_value: string;
  estimated_time_min: string;
  is_active: boolean;
}

export interface DeliveryAreaSaveData {
  name: string;
  // null explicito ao limpar opcional: undefined seria omitido no
  // update e a coluna velha sobreviveria (main).
  description: string | null;
  delivery_fee: number;
  minimum_order_value: number | null;
  estimated_time_min: number;
  is_active: boolean;
}

export type DeliveryAreaFormErrors = Partial<
  Record<"name" | "delivery_fee" | "minimum_order_value" | "estimated_time_min", string>
>;

export type DeliveryAreaFormJudgement =
  | { ok: true; data: DeliveryAreaSaveData }
  | { ok: false; errors: DeliveryAreaFormErrors };

function moneyField(value: unknown): string {
  const parsed = parseMenuPrice(value);
  return parsed === null ? "" : String(parsed);
}

function timeField(value: unknown): string {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1
    ? String(value)
    : "";
}

/** Valores iniciais: nova area nasce sem taxa (nunca gratis por padrao). */
export function buildDeliveryAreaFormFields(
  area?: DeliveryArea | null,
): DeliveryAreaFormFields {
  if (!area) {
    return {
      name: "",
      description: "",
      delivery_fee: "",
      minimum_order_value: "",
      estimated_time_min: "30",
      is_active: true,
    };
  }
  return {
    name: area.name,
    description: area.description || "",
    delivery_fee: moneyField(area.delivery_fee),
    // 0 gravado e minimo zero provado, nao ausencia: preserva "0".
    minimum_order_value:
      area.minimum_order_value === null || area.minimum_order_value === undefined
        ? ""
        : moneyField(area.minimum_order_value),
    estimated_time_min: timeField(area.estimated_time_min),
    is_active: area.is_active,
  };
}

export function judgeDeliveryAreaForm(
  fields: DeliveryAreaFormFields,
): DeliveryAreaFormJudgement {
  const errors: DeliveryAreaFormErrors = {};

  const name = fields.name.trim();
  if (!name) errors.name = "Informe o nome da área.";

  const deliveryFee =
    fields.delivery_fee.trim() === "" ? null : parseMenuPrice(fields.delivery_fee);
  if (deliveryFee === null) {
    errors.delivery_fee =
      "Informe a taxa de entrega (0 apenas se a entrega for grátis).";
  }

  let minimumOrder: number | null = null;
  if (fields.minimum_order_value.trim() !== "") {
    const parsed = parseMenuPrice(fields.minimum_order_value);
    if (parsed === null) {
      errors.minimum_order_value =
        "Pedido mínimo inválido: use valor maior ou igual a zero, com até 2 casas.";
    } else {
      minimumOrder = parsed;
    }
  }

  const timeRaw = fields.estimated_time_min.trim();
  const estimatedTime = /^\d+$/.test(timeRaw) ? Number(timeRaw) : NaN;
  if (!Number.isSafeInteger(estimatedTime) || estimatedTime < 1) {
    errors.estimated_time_min = "Informe o tempo estimado em minutos (inteiro, mínimo 1).";
  }

  if (Object.keys(errors).length > 0 || deliveryFee === null) {
    return { ok: false, errors };
  }

  const description = fields.description.trim();
  return {
    ok: true,
    data: {
      name,
      description: description || null,
      delivery_fee: deliveryFee,
      minimum_order_value: minimumOrder,
      estimated_time_min: estimatedTime,
      is_active: fields.is_active,
    },
  };
}
