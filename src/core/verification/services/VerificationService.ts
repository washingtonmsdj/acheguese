/**
 * Owner-facing API for the canonical profile-verification aggregate.
 * Administrative reads and decisions belong to VerificationAdminService.
 *
 * Every read/ack is checked against the commanded target before it can be
 * presented as state: a payload for another profile/type, a malformed row
 * or a `null` list payload is an error, never "no verification" / success.
 */
import { supabase } from "@/integrations/supabase";
import { trackError } from "@/shared/utils/errorTracking";
import {
  VERIFICATION_STATUS,
  VERIFICATION_TYPE,
  type Verification,
  type VerificationRequestResult,
  type VerificationStatus,
  type VerificationType,
} from "@/core/verification/types";

export interface CreateVerificationParams {
  profile_id: string;
  verification_type: VerificationType;
  document_url?: string;
  document_type?: string;
  notes?: string;
}

const VERIFICATION_COLUMNS =
  "id, profile_id, verification_type, status, document_url, document_type, notes, review_reason, submitted_at, reviewed_at, reviewed_by, created_at, updated_at";

const STATUSES = new Set<string>(Object.values(VERIFICATION_STATUS));
const TYPES = new Set<string>(Object.values(VERIFICATION_TYPE));

function reportFailure(action: string, error: unknown, metadata?: Record<string, unknown>): void {
  trackError(error instanceof Error ? error : new Error(String(error)), {
    component: "VerificationService",
    action,
    metadata,
  });
}

function invalidResponse(): Error {
  return new Error("Invalid profile verification response");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isDateString(value: unknown): value is string {
  return isNonEmptyString(value) && Number.isFinite(Date.parse(value));
}

function isNullableDateString(value: unknown): value is string | null {
  return value === null || isDateString(value);
}

function assertProfileId(profileId: unknown): asserts profileId is string {
  if (!isNonEmptyString(profileId) || profileId !== profileId.trim()) {
    throw new Error("Invalid profile verification profile_id");
  }
}

function assertVerificationType(
  verificationType: unknown,
): asserts verificationType is VerificationType {
  if (typeof verificationType !== "string" || !TYPES.has(verificationType)) {
    throw new Error("Invalid profile verification verification_type");
  }
}

/**
 * Parses one row and proves it belongs to the commanded profile (and type,
 * when commanded). Anything else throws instead of leaking into the UI as
 * this profile's verification state.
 */
function parseVerification(
  value: unknown,
  profileId: string,
  verificationType?: VerificationType,
): Verification {
  if (!isRecord(value)) throw invalidResponse();

  const {
    id,
    profile_id,
    verification_type,
    status,
    document_url,
    document_type,
    notes,
    review_reason,
    submitted_at,
    reviewed_at,
    reviewed_by,
    created_at,
    updated_at,
  } = value;

  if (
    !isNonEmptyString(id) ||
    profile_id !== profileId ||
    typeof verification_type !== "string" ||
    !TYPES.has(verification_type) ||
    (verificationType !== undefined && verification_type !== verificationType) ||
    typeof status !== "string" ||
    !STATUSES.has(status) ||
    !isNullableString(document_url) ||
    !isNullableString(document_type) ||
    !isNullableString(notes) ||
    !isNullableString(review_reason) ||
    !isDateString(submitted_at) ||
    !isNullableDateString(reviewed_at) ||
    !isNullableString(reviewed_by) ||
    !isDateString(created_at) ||
    !isDateString(updated_at)
  ) {
    throw invalidResponse();
  }

  return {
    id,
    profile_id: profileId,
    verification_type: verification_type as VerificationType,
    status: status as VerificationStatus,
    document_url,
    document_type,
    notes,
    review_reason,
    submitted_at,
    reviewed_at,
    reviewed_by,
    created_at,
    updated_at,
  };
}

function parseRequestResult(
  value: unknown,
  params: CreateVerificationParams,
): VerificationRequestResult {
  if (!isRecord(value)) throw invalidResponse();

  const { id, profile_id, verification_type, status, submitted_at } = value;

  if (
    !isNonEmptyString(id) ||
    profile_id !== params.profile_id ||
    verification_type !== params.verification_type ||
    typeof status !== "string" ||
    !STATUSES.has(status) ||
    !isDateString(submitted_at)
  ) {
    throw invalidResponse();
  }

  return {
    id,
    profile_id: params.profile_id,
    verification_type: params.verification_type,
    status: status as VerificationStatus,
    submitted_at,
  };
}

export class VerificationService {
  static async getProfileVerifications(profileId: string): Promise<Verification[]> {
    assertProfileId(profileId);

    const { data, error } = await supabase
      .from("verification")
      .select(VERIFICATION_COLUMNS)
      .eq("profile_id", profileId)
      .order("submitted_at", { ascending: false });

    if (error) {
      reportFailure("getProfileVerifications", error, { profileId });
      throw error;
    }

    // A null payload is not a proven empty list.
    if (!Array.isArray(data)) throw invalidResponse();

    const verifications = data.map((row) => parseVerification(row, profileId));

    const seenIds = new Set<string>();
    const seenTypes = new Set<string>();
    let previousSubmittedAt = Number.POSITIVE_INFINITY;
    for (const verification of verifications) {
      const submittedAt = Date.parse(verification.submitted_at);
      if (
        seenIds.has(verification.id) ||
        seenTypes.has(verification.verification_type) ||
        submittedAt > previousSubmittedAt
      ) {
        throw invalidResponse();
      }
      seenIds.add(verification.id);
      seenTypes.add(verification.verification_type);
      previousSubmittedAt = submittedAt;
    }

    return verifications;
  }

  static async getVerification(
    profileId: string,
    verificationType: VerificationType,
  ): Promise<Verification | null> {
    assertProfileId(profileId);
    assertVerificationType(verificationType);

    const { data, error } = await supabase
      .from("verification")
      .select(VERIFICATION_COLUMNS)
      .eq("profile_id", profileId)
      .eq("verification_type", verificationType)
      .maybeSingle();

    if (error) {
      reportFailure("getVerification", error, { profileId, verificationType });
      throw error;
    }

    // maybeSingle: null is the proven absence; a row must prove its target.
    if (data === null) return null;
    return parseVerification(data, profileId, verificationType);
  }

  static async isVerified(
    profileId: string,
    verificationType: VerificationType,
  ): Promise<boolean> {
    const verification = await this.getVerification(profileId, verificationType);
    return verification?.status === VERIFICATION_STATUS.APPROVED;
  }

  static async createVerificationRequest(
    params: CreateVerificationParams,
  ): Promise<VerificationRequestResult> {
    assertProfileId(params?.profile_id);
    assertVerificationType(params?.verification_type);
    for (const field of ["document_url", "document_type", "notes"] as const) {
      const value = params[field];
      if (value !== undefined && typeof value !== "string") {
        throw new Error(`Invalid profile verification ${field}`);
      }
    }

    const { data, error } = await supabase.rpc("request_profile_verification", {
      p_profile_id: params.profile_id,
      p_verification_type: params.verification_type,
      p_document_url: params.document_url ?? null,
      p_document_type: params.document_type ?? null,
      p_notes: params.notes ?? null,
    });

    if (error) {
      reportFailure("createVerificationRequest", error, {
        profileId: params.profile_id,
        verificationType: params.verification_type,
      });
      throw error;
    }

    // Success only with an ack echoing the commanded profile and type.
    return parseRequestResult(data, params);
  }
}

export const verificationService = VerificationService;
