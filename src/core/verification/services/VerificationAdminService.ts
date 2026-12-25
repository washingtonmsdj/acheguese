import {
  resolveSupabaseFunctionErrorMessage,
  supabase,
} from "@/integrations/supabase";
import type {
  VerificationDecision,
  VerificationListPage,
  VerificationReviewItem,
  VerificationStats,
  VerificationStatus,
} from "@/core/verification/types";

/** Teto de leitura por status; a UI sinaliza quando a lista bate nele. */
export const VERIFICATION_ADMIN_LIST_LIMIT = 100;

interface AdminVerificationResponse {
  items?: VerificationReviewItem[];
  total?: number;
  pending?: number;
  approved?: number;
  rejected?: number;
  revoked?: number;
  verification?: unknown;
  error?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isCounter(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isReviewItem(
  value: unknown,
  status: VerificationStatus,
): value is VerificationReviewItem {
  if (!isRecord(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    isNonEmptyString(value.profile_id) &&
    value.status === status &&
    isNonEmptyString(value.display_name)
  );
}

const DECISION_STATUS: Record<VerificationDecision, VerificationStatus> = {
  approve: "approved",
  reject: "rejected",
  revoke: "revoked",
};

/**
 * Ack de mutação: as RPCs `review_profile_verification` e
 * `set_profile_verification_badge` sempre devolvem o objeto da linha
 * gravada (`{id, profile_id, status, ...}`). Só a presença da chave
 * `verification` não prova nada — `null`/`{}`/linha de outro alvo ou
 * status diferente do comandado é sucesso falso (mutação sem linha) e
 * lança, para a UI não toastar aprovado nem fechar o dialog.
 */
function assertVerificationAck(
  response: AdminVerificationResponse,
  expected: {
    status: VerificationStatus;
    verificationId?: string;
    profileId?: string;
  },
  invalidMessage: string,
): void {
  const ack = response.verification;
  if (
    !isRecord(ack) ||
    typeof ack.id !== "string" ||
    !ack.id ||
    ack.status !== expected.status ||
    (expected.verificationId !== undefined &&
      ack.id !== expected.verificationId) ||
    (expected.profileId !== undefined && ack.profile_id !== expected.profileId)
  ) {
    throw new Error(invalidMessage);
  }
}

async function invokeAdminVerification(
  body: Record<string, unknown>,
): Promise<AdminVerificationResponse> {
  const { data, error } = await supabase.functions.invoke("admin-verify-profile", {
    body,
  });

  if (error) {
    const message =
      (await resolveSupabaseFunctionErrorMessage(error)) ??
      "Profile verification request failed";
    throw new Error(message);
  }

  if (!isRecord(data)) {
    throw new Error("Invalid profile verification response");
  }

  if (typeof data.error === "string" && data.error.trim()) {
    throw new Error(data.error);
  }

  return data as AdminVerificationResponse;
}

export class VerificationAdminService {
  static async list(
    status: VerificationStatus,
    options: { limit?: number; offset?: number } = {},
  ): Promise<VerificationListPage> {
    const limit = options.limit ?? VERIFICATION_ADMIN_LIST_LIMIT;
    const offset = options.offset ?? 0;
    const response = await invokeAdminVerification({
      action: "list",
      status,
      limit,
      offset,
    });

    if (
      !Array.isArray(response.items) ||
      !isCounter(response.total) ||
      response.items.length > limit ||
      response.total < response.items.length ||
      (response.items.length > 0 && response.total < offset + response.items.length) ||
      (response.items.length < limit && offset < response.total && offset + response.items.length !== response.total) ||
      !response.items.every((item) => isReviewItem(item, status)) ||
      new Set(response.items.map((item) => item.id)).size !== response.items.length
    ) {
      throw new Error("Invalid profile verification list response");
    }

    return { items: response.items, total: response.total };
  }

  static async getStats(): Promise<VerificationStats> {
    const response = await invokeAdminVerification({ action: "stats" });
    const { pending, approved, rejected, revoked } = response;

    if (
      !isCounter(pending) ||
      !isCounter(approved) ||
      !isCounter(rejected) ||
      !isCounter(revoked)
    ) {
      throw new Error("Invalid profile verification stats response");
    }

    const calculatedTotal = pending + approved + rejected + revoked;
    const total = response.total;
    if (total !== undefined && (!isCounter(total) || total !== calculatedTotal)) {
      throw new Error("Invalid profile verification stats response");
    }

    return {
      total: total ?? calculatedTotal,
      pending,
      approved,
      rejected,
      revoked,
    };
  }

  static async review(
    verificationId: string,
    decision: VerificationDecision,
    reason?: string,
  ): Promise<void> {
    const response = await invokeAdminVerification({
      action: "review",
      verification_id: verificationId,
      decision,
      reason,
    });

    assertVerificationAck(
      response,
      { status: DECISION_STATUS[decision], verificationId },
      "Invalid profile verification review response",
    );
  }

  static async verifyProfile(profileId: string, reason?: string): Promise<void> {
    const response = await invokeAdminVerification({
      action: "verify_profile",
      profile_id: profileId,
      reason,
    });

    assertVerificationAck(
      response,
      { status: DECISION_STATUS.approve, profileId },
      "Invalid profile verification command response",
    );
  }
}

export const verificationAdminService = VerificationAdminService;
