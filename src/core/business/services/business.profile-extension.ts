import { supabase } from "@/integrations/supabase";
import { ProfileRpcService } from "@/core/profiles/services/ProfileRpcService";
import { BusinessBrokerOutcomeUnknownError } from "./BusinessBrokerOutcomeUnknownError";

/**
 * Extensao de perfil da empresa (editor /conta/editar).
 *
 * Leitura: select direto em business_data (leitura nao e autoridade de
 * escrita). Escrita: broker profile-rpc (ProfileRpcService.updateBusiness),
 * a mesma autoridade de business.mutations.ts — nao reintroduzir update
 * direto em business_data aqui. O patch e uma allowlist estreita, subconjunto
 * de BUSINESS_PATCH_KEYS da Edge profile-rpc: os campos que o editor expoe
 * (legal_name/cnpj/company_type/industry + endereco textual legado) e os de
 * round-trip (employee_count/founded_year). business_hours NAO entra: o
 * editor nao edita horarios e o SSOT de horarios e o dashboard
 * (updateBusiness horario_funcionamento -> linhas business_hours + shadow);
 * reescrever a coluna legada a partir do round-trip era fonte paralela.
 * tax_id/profile_id/timestamps sao server-owned e descartados.
 */
export interface BusinessProfileExtensionRecord {
  profile_id: string;
  legal_name: string | null;
  cnpj?: string | null;
  tax_id?: string | null;
  company_type?: "mei" | "ltda" | "sa" | "eireli" | "other" | null;
  industry?: string | null;
  employee_count?: "1-10" | "11-50" | "51-200" | "201-500" | "500+" | null;
  founded_year?: number | null;
  business_address?: string | null;
  business_city?: string | null;
  business_state?: string | null;
  business_zip?: string | null;
  business_hours?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export type BusinessProfileExtensionUpdate = Partial<
  Omit<
    BusinessProfileExtensionRecord,
    "profile_id" | "created_at" | "updated_at" | "tax_id" | "business_hours"
  >
>;

type QueryError = { message?: string | null };

type QuerySingleResult<T> = {
  data: T | null;
  error: QueryError | null;
};

type QueryBuilder<T> = {
  select(columns?: string): QueryBuilder<T>;
  eq(column: string, value: unknown): QueryBuilder<T>;
  maybeSingle(): Promise<QuerySingleResult<T>>;
};

type BusinessProfileExtensionDb = {
  from<T = never>(table: string): QueryBuilder<T>;
};

const db = supabase as unknown as BusinessProfileExtensionDb;

const BUSINESS_PROFILE_EXTENSION_SELECT = [
  "profile_id",
  "legal_name",
  "cnpj",
  "tax_id",
  "company_type",
  "industry",
  "employee_count",
  "founded_year",
  "business_address",
  "business_city",
  "business_state",
  "business_zip",
  "business_hours",
  "created_at",
  "updated_at",
].join(",");

/** Campos gravaveis pelo editor; espelho do subconjunto aceito pela Edge. */
const BROKER_PATCH_FIELDS = [
  "legal_name",
  "cnpj",
  "company_type",
  "industry",
  "employee_count",
  "founded_year",
  "business_address",
  "business_city",
  "business_state",
  "business_zip",
] as const;

/**
 * Chaves que o round-trip do editor carrega mas nao sao gravaveis aqui:
 * server-owned (profile_id/tax_id/timestamps) e business_hours (SSOT e o
 * dashboard). Qualquer outra chave e erro de programacao e falha alto,
 * como a Edge faria com "Unsupported business field".
 */
const IGNORED_ROUND_TRIP_FIELDS = new Set([
  "profile_id",
  "tax_id",
  "created_at",
  "updated_at",
  "business_hours",
]);

interface BusinessBrokerResult {
  success: boolean;
  data?: {
    profile_id: string;
    business_data_id: string;
    slug?: string | null;
    status?: string | null;
  };
  error?: string;
}

interface BusinessOperationReceipt {
  found: boolean;
  status?: "pending" | "committed" | "rejected";
  result?: BusinessBrokerResult | null;
}

const RECONCILIATION_DELAYS_MS = [0, 250, 750] as const;

async function reconcileExtensionOperation(
  operationId: string,
): Promise<BusinessBrokerResult | null> {
  for (const delayMs of RECONCILIATION_DELAYS_MS) {
    if (delayMs > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, delayMs));
    }
    try {
      const receipt =
        await ProfileRpcService.getBusinessOperation<BusinessOperationReceipt>(
          operationId,
        );
      if (
        receipt?.found &&
        (receipt.status === "committed" || receipt.status === "rejected")
      ) {
        return receipt.result ?? null;
      }
    } catch {
      // Leitura de reconciliacao falhou; tenta o proximo delay.
    }
  }
  return null;
}

export async function getBusinessProfileExtension(
  profileId: string,
): Promise<BusinessProfileExtensionRecord | null> {
  const { data, error } = await db
    .from<BusinessProfileExtensionRecord>("business_data")
    .select(BUSINESS_PROFILE_EXTENSION_SELECT)
    .eq("profile_id", profileId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message || "Failed to load business profile extension");
  }

  return data;
}

export async function updateBusinessProfileExtension(
  profileId: string,
  updates: BusinessProfileExtensionUpdate,
): Promise<BusinessProfileExtensionRecord> {
  const raw = updates as Record<string, unknown>;
  const businessPatch: Record<string, unknown> = {};

  for (const key of Object.keys(raw)) {
    if (IGNORED_ROUND_TRIP_FIELDS.has(key)) continue;
    if (!(BROKER_PATCH_FIELDS as readonly string[]).includes(key)) {
      throw new Error(`Unsupported business profile extension field: ${key}`);
    }
    if (raw[key] !== undefined) {
      businessPatch[key] = raw[key];
    }
  }

  if (Object.keys(businessPatch).length > 0) {
    const operationId = crypto.randomUUID();
    let result: BusinessBrokerResult;
    try {
      result = await ProfileRpcService.updateBusiness<BusinessBrokerResult>(
        profileId,
        {
          operationId,
          businessPatch,
          addressPatch: null,
          contactChannels: null,
          businessHours: null,
        },
      );
    } catch {
      const reconciled = await reconcileExtensionOperation(operationId);
      if (reconciled?.success && reconciled.data?.profile_id === profileId) {
        result = reconciled;
      } else if (reconciled && !reconciled.success) {
        throw new Error(
          reconciled.error || "Broker rejeitou atualizacao da empresa",
        );
      } else {
        throw new BusinessBrokerOutcomeUnknownError("update", operationId);
      }
    }

    if (!result.success) {
      throw new Error(result.error || "Broker rejeitou atualizacao da empresa");
    }
    if (result.data?.profile_id !== profileId) {
      throw new Error("Broker nao retornou recibo valido da empresa atualizada");
    }
  }

  const data = await getBusinessProfileExtension(profileId);
  if (!data) {
    throw new Error("Business profile extension not found after update");
  }
  return data;
}
