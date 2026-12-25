import { extractErrorMessage } from "@/shared/utils/friendlyError";
/**
 * GATE 7: OPERATIONAL VERIFICATION SERVICE
 *
 * Browser-facing facade for server-authoritative PIN verification.
 * PIN generation, hashing, expiry, attempt counting and verification state
 * changes live in Postgres RPCs. Browser code never receives pin_hash.
 */
import { logger } from '@/shared/utils/logger';
import { supabase } from '@/integrations/supabase';
import type {
  OperationalVerification,
  VerifyPINParams,
  VerifyPINResult,
  VerificationStatusSummary,
  RequesterPinResult,
} from '../types/OperationalVerification';
import {
  PIN_CONFIG as CONFIG,
  VERIFICATION_ERRORS as ERRORS,
  VERIFICATION_SUCCESS as SUCCESS,
} from '../types/OperationalVerification';

export interface ServiceResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
}

type RpcError = { message?: string | null; code?: string | null } | null;
type RpcResult<T> = { data: T | null; error: RpcError };
type OperationalVerificationRpcClient = {
  rpc<T = unknown>(
    functionName: string,
    args: Record<string, unknown>,
  ): Promise<RpcResult<T>>;
};

const verificationRpc = supabase as unknown as OperationalVerificationRpcClient;

type RefreshPinRpcResult = {
  verification_id?: unknown;
  pin?: unknown;
  expires_at?: unknown;
};

type VerifyPinRpcResult = {
  verified?: unknown;
  code?: unknown;
  attempts_remaining?: unknown;
};

type VerificationStatusRpcResult = {
  id: string;
  ride_id: string;
  verification_type: 'pin';
  is_required: boolean;
  required_by: OperationalVerification['required_by'];
  required_at: string | null;
  status: OperationalVerification['status'];
  pin_generated_at: string | null;
  pin_expires_at: string | null;
  verified_at: string | null;
  verified_by: string | null;
  verification_attempts: number;
  last_attempt_at: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * Attempt counts are security state, and the RPC payloads are only typed
 * declarations over the wire JSON: `typeof NaN === 'number'`, so a raw
 * typeof check let NaN, fractions, negatives and over-max values flow
 * into the summary that locks the PIN UI. A remaining count is only
 * proven when it is a finite integer inside [0, MAX_ATTEMPTS]; anything
 * else is absence (undefined), never a fabricated number.
 */
export function normalizeVerificationAttemptsRemaining(
  value: unknown,
): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  if (!Number.isInteger(value) || value < 0 || value > CONFIG.MAX_ATTEMPTS) {
    return undefined;
  }
  return value;
}

/**
 * Used attempts feed `MAX_ATTEMPTS - used` in the summary. An unproven
 * used count must fail closed: assuming the maximum keeps the summary at
 * 0 remaining instead of advertising attempts that may not exist.
 */
export function normalizeVerificationAttemptsUsed(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return CONFIG.MAX_ATTEMPTS;
  }
  if (!Number.isInteger(value) || value < 0) return CONFIG.MAX_ATTEMPTS;
  return value;
}

const VERIFICATION_STATUSES = new Set([
  'not_required',
  'pending',
  'verified',
  'failed',
]);

const VERIFICATION_REQUIRED_BY = new Set([
  'admin',
  'passenger',
  'driver',
  'sender',
  'operation',
]);

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidDateString(value: unknown): value is string {
  return isNonEmptyString(value) && Number.isFinite(Date.parse(value));
}

function isNullableDateString(value: unknown): boolean {
  return value === null || isValidDateString(value);
}

/**
 * The status row decides whether boarding/delivery confirmation may skip
 * the PIN, so it is security state, not presentation data: the RPC payload
 * is only a typed declaration over the wire JSON. A malformed row, a row
 * for another ride, or a contradictory waiver/verified claim must fail
 * closed (`success: false` at the caller) instead of being read as
 * "PIN not required" / "already verified". The combinations judged here
 * are the ones the server RPCs write atomically: waiver is
 * `is_required=false` + `status='not_required'` + no `required_by`, and
 * verification stamps `verified_at`/`verified_by` together.
 */
function assertVerificationStatusRow(
  data: unknown,
  rideId: string,
): VerificationStatusRpcResult {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Invalid operational PIN status response');
  }
  const row = data as Record<string, unknown>;

  const requiredByValid =
    row.is_required === true
      ? typeof row.required_by === 'string' &&
        VERIFICATION_REQUIRED_BY.has(row.required_by)
      : row.required_by === null;

  const waiverConsistent =
    typeof row.is_required === 'boolean' &&
    (row.is_required
      ? row.status !== 'not_required'
      : row.status === 'not_required');

  const verifiedConsistent =
    row.status !== 'verified' ||
    (isValidDateString(row.verified_at) && isNonEmptyString(row.verified_by));

  if (
    !isNonEmptyString(row.id) ||
    row.ride_id !== rideId ||
    row.verification_type !== 'pin' ||
    typeof row.is_required !== 'boolean' ||
    typeof row.status !== 'string' ||
    !VERIFICATION_STATUSES.has(row.status) ||
    !requiredByValid ||
    !waiverConsistent ||
    !verifiedConsistent ||
    !isNullableDateString(row.required_at) ||
    !isNullableDateString(row.pin_generated_at) ||
    !isNullableDateString(row.pin_expires_at) ||
    !isNullableDateString(row.verified_at) ||
    !isNullableDateString(row.last_attempt_at) ||
    !(row.verified_by === null || isNonEmptyString(row.verified_by)) ||
    !isValidDateString(row.created_at) ||
    !isValidDateString(row.updated_at)
  ) {
    throw new Error('Invalid operational PIN status response');
  }

  return row as unknown as VerificationStatusRpcResult;
}

function verificationErrorForCode(code: string): string {
  switch (code) {
    case 'verification_not_found':
      return ERRORS.VERIFICATION_NOT_FOUND;
    case 'already_verified':
      return ERRORS.VERIFICATION_ALREADY_VERIFIED;
    case 'pin_expired':
      return ERRORS.PIN_EXPIRED;
    case 'max_attempts_reached':
      return ERRORS.MAX_ATTEMPTS_REACHED;
    case 'pin_not_generated':
      return ERRORS.PIN_NOT_GENERATED;
    case 'invalid_pin':
      return ERRORS.INVALID_PIN;
    default:
      return ERRORS.INVALID_PIN;
  }
}

function toOperationalVerification(
  data: VerificationStatusRpcResult,
): OperationalVerification {
  return {
    ...data,
    verification_attempts: normalizeVerificationAttemptsUsed(data.verification_attempts),
    // The status RPC deliberately never exposes the persisted hash.
    pin_hash: null,
  } as OperationalVerification;
}

function toVerificationSummary(
  verification: OperationalVerification,
): VerificationStatusSummary {
  return {
    isRequired: verification.is_required,
    status: verification.status,
    verified: verification.status === 'verified',
    attemptsRemaining: Math.max(
      0,
      CONFIG.MAX_ATTEMPTS - verification.verification_attempts,
    ),
    expiresAt: verification.pin_expires_at,
  };
}

export class OperationalVerificationService {
  /**
   * Issues or rotates the active ride PIN for the authenticated requester.
   * The plaintext code is returned once and is never persisted.
   */
  static async refreshRequesterPIN(
    rideId: string,
  ): Promise<ServiceResult<RequesterPinResult>> {
    try {
      const { data, error } = await verificationRpc.rpc<RefreshPinRpcResult>(
        'refresh_operational_pin_for_requester',
        { p_ride_id: rideId },
      );

      if (error) throw new Error(error.message || 'Failed to issue operational PIN');
      if (
        !data ||
        !isNonEmptyString(data.verification_id) ||
        typeof data.pin !== 'string' ||
        !this.isValidPINFormat(data.pin) ||
        !isValidDateString(data.expires_at)
      ) {
        throw new Error('Invalid operational PIN issue response');
      }

      return {
        success: true,
        data: {
          verificationId: data.verification_id,
          pin: data.pin,
          expiresAt: data.expires_at,
        },
      };
    } catch (error) {
      logger.error('Error issuing requester PIN:', error);
      return {
        success: false,
        error: extractErrorMessage(error, 'Failed to issue operational PIN'),
      };
    }
  }

  /**
   * Verifies a PIN entirely in Postgres. The database derives the actor from
   * the active authenticated Profile; callers cannot choose verified_by.
   */
  static async verifyPIN(
    params: VerifyPINParams,
  ): Promise<ServiceResult<VerifyPINResult>> {
    try {
      const { rideId, pin } = params;
      if (!this.isValidPINFormat(pin)) {
        return { success: false, error: ERRORS.INVALID_PIN };
      }

      const { data, error } = await verificationRpc.rpc<VerifyPinRpcResult>(
        'verify_operational_pin',
        { p_ride_id: rideId, p_pin: pin },
      );

      if (error) throw new Error(error.message || 'Failed to verify PIN');
      if (!data || typeof data.verified !== 'boolean') {
        throw new Error('Invalid operational PIN verification response');
      }

      const code = typeof data.code === 'string' ? data.code : 'invalid_pin';
      const attemptsRemaining = normalizeVerificationAttemptsRemaining(data.attempts_remaining);

      if (data.verified === true) {
        return {
          success: true,
          data: {
            verified: true,
            attemptsRemaining,
            message: SUCCESS.PIN_VERIFIED,
          },
        };
      }

      const errorMessage = verificationErrorForCode(code);
      return {
        success: false,
        error: errorMessage,
        data: {
          verified: false,
          attemptsRemaining,
          message:
            code === 'invalid_pin' && attemptsRemaining !== undefined
              ? `Invalid PIN. ${attemptsRemaining} attempts remaining.`
              : errorMessage,
        },
      };
    } catch (error) {
      logger.error('Error verifying PIN:', error);
      return {
        success: false,
        error: extractErrorMessage(error, 'Failed to verify PIN'),
      };
    }
  }

  /**
   * Result-bearing status read used by security-sensitive callers.
   *
   * `success: true, data: null` means the authoritative RPC succeeded and no
   * verification row exists, which is a valid "PIN not required" state for
   * rides whose passenger and driver did not opt into PIN verification.
   *
   * `success: false` means the security state could not be established. UI
   * callers must fail closed instead of treating that condition as no PIN.
   */
  static async getVerificationStatusResult(
    rideId: string,
  ): Promise<ServiceResult<OperationalVerification | null>> {
    try {
      const { data, error } = await verificationRpc.rpc<VerificationStatusRpcResult>(
        'get_operational_verification_status',
        { p_ride_id: rideId },
      );

      if (error) {
        throw new Error(error.message || 'Failed to read verification status');
      }

      return {
        success: true,
        data:
          data === null
            ? null
            : toOperationalVerification(assertVerificationStatusRow(data, rideId)),
      };
    } catch (error) {
      logger.error('Error getting verification status:', error);
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to read verification status',
      };
    }
  }

  /**
   * Compatibility read for non-authoritative presentation code. Security-
   * sensitive flows must use getVerificationStatusResult so read failures are
   * distinguishable from an absent verification row.
   */
  static async getVerificationStatus(
    rideId: string,
  ): Promise<OperationalVerification | null> {
    const result = await this.getVerificationStatusResult(rideId);
    return result.success ? (result.data ?? null) : null;
  }

  static async getVerificationStatusSummaryResult(
    rideId: string,
  ): Promise<ServiceResult<VerificationStatusSummary | null>> {
    const result = await this.getVerificationStatusResult(rideId);
    if (!result.success) {
      return { success: false, error: result.error };
    }

    return {
      success: true,
      data: result.data ? toVerificationSummary(result.data) : null,
    };
  }

  static async getVerificationStatusSummary(
    rideId: string,
  ): Promise<VerificationStatusSummary | null> {
    const result = await this.getVerificationStatusSummaryResult(rideId);
    return result.success ? (result.data ?? null) : null;
  }

  /**
   * PIN requirement is server-owned. The browser only consumes the sanitized
   * status and may ask the requester-only issuer for a new code.
   */
  static isValidPINFormat(pin: string): boolean {
    return /^\d{4}$/.test(pin);
  }
}
