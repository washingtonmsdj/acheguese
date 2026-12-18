import { invokeNullableSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { getStateByCode } from "../data/brazilianStates";

type LocationRpcAction = "upsertCanonicalCityByIbge";

const FUNCTION_NAME = "location-rpc";
const SERVICE_NAME = "LocationRpcService";

/**
 * Prefixo do código IBGE de município por UF (dois primeiros dígitos dos
 * 7 do código municipal). Sem essa conferência, um código de outra UF
 * semeava cidade canônica no estado errado.
 */
const IBGE_UF_PREFIX: Readonly<Record<string, string>> = {
  AC: "12",
  AL: "27",
  AM: "13",
  AP: "16",
  BA: "29",
  CE: "23",
  DF: "53",
  ES: "32",
  GO: "52",
  MA: "21",
  MG: "31",
  MS: "50",
  MT: "51",
  PA: "15",
  PB: "25",
  PE: "26",
  PI: "22",
  PR: "41",
  RJ: "33",
  RN: "24",
  RO: "11",
  RR: "14",
  RS: "43",
  SC: "42",
  SE: "28",
  SP: "35",
  TO: "17",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isProvenId(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed !== "undefined" && trimmed !== "null";
}

/**
 * Só território provado pode ser semeado: UF real (SSOT `brazilianStates`),
 * nome de cidade com letras e código IBGE municipal de 7 dígitos cujo
 * prefixo é o da UF informada. Qualquer desvio retorna `null` e nenhuma
 * escrita é disparada (fail-closed; o chamador segue sem seed).
 */
function normalizeSeedInput(input: unknown): {
  stateCode: string;
  cityName: string;
  ibgeCode: string;
} | null {
  if (!isRecord(input)) return null;
  const { stateCode, cityName, ibgeCode } = input;
  if (
    typeof stateCode !== "string" ||
    typeof cityName !== "string" ||
    typeof ibgeCode !== "string"
  ) {
    return null;
  }

  const normalizedStateCode = stateCode.trim().toUpperCase();
  if (!getStateByCode(normalizedStateCode)) return null;

  const normalizedCityName = cityName.trim().replace(/\s+/g, " ");
  if (normalizedCityName.length < 2 || !/\p{L}/u.test(normalizedCityName)) {
    return null;
  }

  const normalizedIbgeCode = ibgeCode.trim();
  if (!/^\d{7}$/.test(normalizedIbgeCode)) return null;
  if (!normalizedIbgeCode.startsWith(IBGE_UF_PREFIX[normalizedStateCode])) {
    return null;
  }

  return {
    stateCode: normalizedStateCode,
    cityName: normalizedCityName,
    ibgeCode: normalizedIbgeCode,
  };
}

/**
 * Sucesso só com cidade e estado provados na resposta. Antes,
 * `Boolean(result?.city?.city_id)` aceitava `"undefined"`, espaço em
 * branco e resposta sem `state_id` como seed confirmado — o chamador
 * invalidava o cache e afirmava território que não existia.
 */
function isProvenSeedResult(result: unknown): boolean {
  if (!isRecord(result) || !isRecord(result.city)) return false;
  const { city_id: cityId, state_id: stateId } = result.city;
  return isProvenId(cityId) && isProvenId(stateId) && cityId.trim() !== stateId.trim();
}

export class LocationRpcService {
  private static async invoke<T>(
    action: LocationRpcAction,
    params: Record<string, unknown> = {},
  ): Promise<T | null> {
    return invokeNullableSupabaseBroker<T, LocationRpcAction>({
      action,
      functionName: FUNCTION_NAME,
      params,
      serviceName: SERVICE_NAME,
    });
  }

  static async upsertCanonicalCityByIbge(input: {
    stateCode: string;
    cityName: string;
    ibgeCode: string;
  }): Promise<boolean> {
    const normalized = normalizeSeedInput(input);
    if (!normalized) return false;

    const result = await this.invoke<unknown>(
      "upsertCanonicalCityByIbge",
      normalized,
    );
    return isProvenSeedResult(result);
  }
}
