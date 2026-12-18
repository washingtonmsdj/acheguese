import { invokeSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import { supabase } from "@/integrations/supabase";
import { TIMEOUTS } from "@/shared/constants";
import { isValidUUID } from "@/shared/utils/validation";

type PrivacyRpcAction =
  | "recordConsent"
  | "requestAccountDeletion"
  | "cancelAccountDeletion";

interface RecordConsentBrokerData {
  consentId: string;
}

interface CancelAccountDeletionBrokerData {
  cancelled: boolean;
}

interface CurrentDeletionStatusRpcResult {
  data: unknown;
  error: { message: string } | null;
}

interface CurrentDeletionStatusRpcCall {
  abortSignal: (signal: AbortSignal) => Promise<CurrentDeletionStatusRpcResult>;
}

interface CurrentDeletionStatusRpcClient {
  rpc: (
    functionName: "get_current_account_deletion_status",
  ) => CurrentDeletionStatusRpcCall;
}

const currentDeletionStatusRpcClient =
  supabase as unknown as CurrentDeletionStatusRpcClient;

export type AccountDeletionStatus =
  | "scheduled"
  | "cancelled"
  | "processing"
  | "completed"
  | "failed";

export interface AccountDeletionStatusReadData {
  status: AccountDeletionStatus;
  scheduledPurgeAt: string;
  daysRemaining: number;
}

export interface AccountDeletionStatusBrokerData
  extends AccountDeletionStatusReadData {
  requestId: string;
  requestedAt: string;
  exportRequested: boolean;
}

export interface RequestAccountDeletionBrokerData
  extends AccountDeletionStatusBrokerData {
  daysUntilPurge: number;
  recoveryPossibleUntil: string;
}

export interface RecordConsentInput {
  consentType: string;
  granted: boolean;
  userAgent?: string | null;
  termsVersion?: string;
  privacyVersion?: string;
}

export interface RequestAccountDeletionInput {
  reason?: string | null;
  exportRequested?: boolean;
}

const FUNCTION_NAME = "privacy-rpc";
const SERVICE_NAME = "PrivacyRpcService";
const DELETION_STATUSES = new Set<AccountDeletionStatus>([
  "scheduled",
  "cancelled",
  "processing",
  "completed",
  "failed",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIsoTimestamp(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    Number.isFinite(Date.parse(value))
  );
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function parseDeletionStatusRead(value: unknown): AccountDeletionStatusReadData {
  if (!isRecord(value)) {
    throw new Error("Privacy authority returned invalid deletion status");
  }

  const status = value.status;
  if (
    typeof status !== "string" ||
    !DELETION_STATUSES.has(status as AccountDeletionStatus) ||
    !isIsoTimestamp(value.scheduledPurgeAt) ||
    !isNonNegativeInteger(value.daysRemaining)
  ) {
    throw new Error("Privacy authority returned invalid deletion status");
  }

  return {
    status: status as AccountDeletionStatus,
    scheduledPurgeAt: value.scheduledPurgeAt,
    daysRemaining: value.daysRemaining,
  };
}

function parseDeletionStatusReceipt(
  value: unknown,
): AccountDeletionStatusBrokerData {
  const base = parseDeletionStatusRead(value);
  if (
    !isRecord(value) ||
    typeof value.requestId !== "string" ||
    !isValidUUID(value.requestId) ||
    !isIsoTimestamp(value.requestedAt) ||
    typeof value.exportRequested !== "boolean"
  ) {
    throw new Error("Privacy broker returned invalid deletion status");
  }

  return {
    ...base,
    requestId: value.requestId,
    requestedAt: value.requestedAt,
    exportRequested: value.exportRequested,
  };
}

function parseDeletionRequest(
  value: unknown,
): RequestAccountDeletionBrokerData {
  const base = parseDeletionStatusReceipt(value);
  // Ack de sucesso e so "scheduled": um recibo cancelled/failed/completed
  // nao confirma solicitacao registrada e nao pode virar sucesso na UI.
  if (base.status !== "scheduled") {
    throw new Error("Privacy broker did not confirm a scheduled deletion");
  }
  if (
    !isRecord(value) ||
    !isNonNegativeInteger(value.daysUntilPurge) ||
    !isIsoTimestamp(value.recoveryPossibleUntil) ||
    value.daysUntilPurge !== base.daysRemaining ||
    value.recoveryPossibleUntil !== base.scheduledPurgeAt
  ) {
    throw new Error("Privacy broker returned invalid deletion request");
  }

  return {
    ...base,
    daysUntilPurge: value.daysUntilPurge,
    recoveryPossibleUntil: value.recoveryPossibleUntil,
  };
}

export class PrivacyRpcService {
  private static async invoke<T>(
    action: PrivacyRpcAction,
    params: Record<string, unknown> = {},
  ): Promise<T> {
    return invokeSupabaseBroker<T, PrivacyRpcAction>({
      action,
      functionName: FUNCTION_NAME,
      noDataMessage: "Privacy broker returned no data",
      params,
      serviceName: SERVICE_NAME,
    });
  }

  static async recordConsent(input: RecordConsentInput): Promise<string> {
    const result = await this.invoke<unknown>("recordConsent", {
      consentType: input.consentType,
      granted: input.granted,
      userAgent: input.userAgent,
      termsVersion: input.termsVersion,
      privacyVersion: input.privacyVersion,
    });

    if (
      !isRecord(result) ||
      typeof result.consentId !== "string" ||
      !isValidUUID(result.consentId)
    ) {
      throw new Error("Privacy broker returned invalid consent receipt");
    }

    return result.consentId;
  }

  static async getDeletionStatus(): Promise<AccountDeletionStatusReadData | null> {
    const { data, error } = await currentDeletionStatusRpcClient
      .rpc("get_current_account_deletion_status")
      .abortSignal(AbortSignal.timeout(TIMEOUTS.PRIVACY_ACCESS_GATE));

    if (error) {
      throw new Error(`Privacy deletion status query failed: ${error.message}`);
    }
    if (data === null) return null;
    return parseDeletionStatusRead(data);
  }

  static async requestAccountDeletion(
    input: RequestAccountDeletionInput,
  ): Promise<RequestAccountDeletionBrokerData> {
    const result = await this.invoke<unknown>("requestAccountDeletion", {
      reason: input.reason ?? null,
      exportRequested: input.exportRequested ?? false,
    });
    return parseDeletionRequest(result);
  }

  static async cancelAccountDeletion(): Promise<boolean> {
    const result = await this.invoke<unknown>("cancelAccountDeletion");
    if (!isRecord(result) || typeof result.cancelled !== "boolean") {
      throw new Error("Privacy broker returned invalid cancellation receipt");
    }
    return result.cancelled;
  }
}
