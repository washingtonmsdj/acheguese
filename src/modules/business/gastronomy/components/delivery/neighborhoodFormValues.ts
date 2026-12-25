/**
 * neighborhoodFormValues — juiz do formulário de bairro (gestor).
 *
 * Contrato: campo customizado vazio é AUSÊNCIA (herda da área);
 * "0" digitado é zero intencional (taxa grátis / sem mínimo);
 * inválido/negativo/>2 casas bloqueia — nunca vira parseFloat
 * truncado ("5,50" não pode virar 5) nem NaN enviado ao service.
 */

export interface NeighborhoodFormFields {
  neighborhood_name: string;
  city: string;
  state: string;
  custom_delivery_fee: string;
  custom_minimum_order: string;
  custom_estimated_time: string;
}

export type NeighborhoodFormErrors = Partial<
  Record<keyof NeighborhoodFormFields, string>
>;

export interface NeighborhoodFormData {
  neighborhood_name: string;
  city: string;
  state: string;
  custom_delivery_fee?: number;
  custom_minimum_order?: number;
  custom_estimated_time?: number;
}

export type NeighborhoodFormJudgement =
  | { ok: true; data: NeighborhoodFormData }
  | { ok: false; errors: NeighborhoodFormErrors };

// Parse manual (sem regex com quantificador aninhado): o gate
// lint:security reprova security/detect-unsafe-regex sem disable.
function isMoneyText(value: string): boolean {
  const separatorIndex = Math.max(value.indexOf("."), value.indexOf(","));
  const integerPart =
    separatorIndex === -1 ? value : value.slice(0, separatorIndex);
  const fractionPart =
    separatorIndex === -1 ? null : value.slice(separatorIndex + 1);
  const isDigits = (part: string) => {
    if (part === "") return false;
    for (let i = 0; i < part.length; i += 1) {
      const code = part.charCodeAt(i);
      if (code < 48 || code > 57) return false;
    }
    return true;
  };
  if (!isDigits(integerPart)) return false;
  if (fractionPart === null) return true;
  return fractionPart.length <= 2 && isDigits(fractionPart);
}
const TIME_PATTERN = /^\d+$/;
const UF_PATTERN = /^[A-Za-z]{2}$/;

function judgeOptionalMoney(
  raw: string,
  label: string,
): { value?: number; error?: string } {
  const trimmed = raw.trim();
  if (trimmed === "") return { value: undefined };
  if (!isMoneyText(trimmed)) {
    return { error: `${label} inválido: use valor maior ou igual a zero, com até 2 casas decimais.` };
  }
  return { value: Number(trimmed.replace(",", ".")) };
}

export function judgeNeighborhoodForm(
  fields: NeighborhoodFormFields,
): NeighborhoodFormJudgement {
  const errors: NeighborhoodFormErrors = {};

  const neighborhood_name = fields.neighborhood_name.trim();
  if (!neighborhood_name) errors.neighborhood_name = "Informe o nome do bairro.";

  const city = fields.city.trim();
  if (!city) errors.city = "Informe a cidade.";

  const state = fields.state.trim().toUpperCase();
  if (!UF_PATTERN.test(state)) {
    errors.state = "Informe a UF com 2 letras (ex.: SP).";
  }

  const fee = judgeOptionalMoney(fields.custom_delivery_fee, "Taxa customizada");
  if (fee.error) errors.custom_delivery_fee = fee.error;

  const minimum = judgeOptionalMoney(
    fields.custom_minimum_order,
    "Pedido mínimo customizado",
  );
  if (minimum.error) errors.custom_minimum_order = minimum.error;

  let custom_estimated_time: number | undefined;
  const rawTime = fields.custom_estimated_time.trim();
  if (rawTime !== "") {
    if (!TIME_PATTERN.test(rawTime) || Number(rawTime) < 1) {
      errors.custom_estimated_time =
        "Tempo customizado inválido: use minutos inteiros, no mínimo 1.";
    } else {
      custom_estimated_time = Number(rawTime);
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    data: {
      neighborhood_name,
      city,
      state,
      custom_delivery_fee: fee.value,
      custom_minimum_order: minimum.value,
      custom_estimated_time,
    },
  };
}
