import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SessionState } from "@/core/session/state/SessionState";
import type { User } from "@/core/session/types";

const getMFAStatus = vi.fn();
const checkMFARequired = vi.fn();
const enrollMFA = vi.fn();
const verifyAndEnableMFA = vi.fn();
const disableMFA = vi.fn();
const listMFAFactors = vi.fn();
const getAssurance = vi.fn();

vi.mock("../services/MFAService", () => ({
  mfaService: {
    getMFAStatus: () => getMFAStatus(),
    checkMFARequired: () => checkMFARequired(),
    enrollMFA: () => enrollMFA(),
    verifyAndEnableMFA: (factorId: string, code: string) =>
      verifyAndEnableMFA(factorId, code),
    disableMFA: (factorId: string) => disableMFA(factorId),
    listMFAFactors: () => listMFAFactors(),
    getAssurance: () => getAssurance(),
  },
}));

import { useMFA } from "./useMFA";

function sessionUser(id: string): User {
  return {
    id,
    email: `${id}@example.com`,
    emailConfirmed: true,
    createdAt: "2026-12-18T00:00:00.000Z",
  };
}

function mfaStatus(mfaEnabled: boolean) {
  return {
    mfaEnabled,
    mfaMethod: mfaEnabled ? ("totp" as const) : null,
    enrolledAt: null,
    lastVerifiedAt: null,
    backupCodesGenerated: false,
    backupCodesCount: 0,
  };
}

const REQUIRED = { required: true };
const NOT_REQUIRED = { required: false };

describe("useMFA account binding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getAssurance.mockResolvedValue({
      currentLevel: "aal2",
      nextLevel: "aal2",
      needsStepUp: false,
    });
    SessionState.clear();
  });

  afterEach(() => {
    act(() => {
      SessionState.clear();
    });
  });

  it("clears the previous account MFA state and refetches on account switch", async () => {
    getMFAStatus
      .mockResolvedValueOnce(mfaStatus(true))
      .mockResolvedValueOnce(mfaStatus(false));
    checkMFARequired
      .mockResolvedValueOnce(NOT_REQUIRED)
      .mockResolvedValueOnce(REQUIRED);
    SessionState.setState({ user: sessionUser("user-a") });

    const { result } = renderHook(() => useMFA());
    await waitFor(() => expect(result.current.isMFAStatusResolved).toBe(true));
    expect(result.current.isMFAEnabled).toBe(true);
    expect(result.current.isMFARequired).toBe(false);

    act(() => {
      SessionState.setState({ user: sessionUser("user-b") });
    });

    // Never present account A's MFA state as account B's while B loads:
    // unresolved and fail-closed (required) until B is actually read.
    expect(result.current.isMFAStatusResolved).toBe(false);
    expect(result.current.isMFARequirementResolved).toBe(false);
    expect(result.current.isMFAEnabled).toBe(false);
    expect(result.current.isMFARequired).toBe(true);

    await waitFor(() => expect(result.current.isMFAStatusResolved).toBe(true));
    expect(result.current.isMFAEnabled).toBe(false);
    expect(result.current.isMFARequired).toBe(true);
    expect(getMFAStatus).toHaveBeenCalledTimes(2);
  });

  it("discards an in-flight status response that resolves after the account changed", async () => {
    let resolveStatusA!: (value: ReturnType<typeof mfaStatus>) => void;
    let resolveRequirementA!: (value: typeof NOT_REQUIRED) => void;
    getMFAStatus
      .mockImplementationOnce(
        () =>
          new Promise<ReturnType<typeof mfaStatus>>((resolve) => {
            resolveStatusA = resolve;
          }),
      )
      .mockResolvedValueOnce(mfaStatus(false));
    checkMFARequired
      .mockImplementationOnce(
        () =>
          new Promise<typeof NOT_REQUIRED>((resolve) => {
            resolveRequirementA = resolve;
          }),
      )
      .mockResolvedValueOnce(REQUIRED);
    SessionState.setState({ user: sessionUser("user-a") });

    const { result } = renderHook(() => useMFA());
    await waitFor(() => expect(getMFAStatus).toHaveBeenCalledTimes(1));

    act(() => {
      SessionState.setState({ user: sessionUser("user-b") });
    });
    await waitFor(() => expect(result.current.isMFAStatusResolved).toBe(true));
    expect(result.current.isMFAEnabled).toBe(false);

    await act(async () => {
      resolveStatusA(mfaStatus(true));
      resolveRequirementA(NOT_REQUIRED);
    });

    expect(result.current.isMFAEnabled).toBe(false);
    expect(result.current.isMFARequired).toBe(true);
  });

  it("clears resolved MFA state on logout and does not fetch without a user", async () => {
    getMFAStatus.mockResolvedValueOnce(mfaStatus(true));
    checkMFARequired.mockResolvedValueOnce(NOT_REQUIRED);
    SessionState.setState({ user: sessionUser("user-a") });

    const { result } = renderHook(() => useMFA());
    await waitFor(() => expect(result.current.isMFAStatusResolved).toBe(true));

    act(() => {
      SessionState.clear();
    });

    expect(result.current.isMFAStatusResolved).toBe(false);
    expect(result.current.isMFARequirementResolved).toBe(false);
    expect(result.current.isMFAEnabled).toBe(false);
    // Fail-closed: unknown requirement is never "not required".
    expect(result.current.isMFARequired).toBe(true);
    expect(getMFAStatus).toHaveBeenCalledTimes(1);
  });

  it("never hands one account's in-flight disable result to another account", async () => {
    getMFAStatus.mockResolvedValue(mfaStatus(true));
    checkMFARequired.mockResolvedValue(REQUIRED);
    let resolveDisableA!: (value: boolean) => void;
    disableMFA.mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          resolveDisableA = resolve;
        }),
    );
    SessionState.setState({ user: sessionUser("user-a") });

    const { result } = renderHook(() => useMFA());
    await waitFor(() => expect(result.current.isMFAStatusResolved).toBe(true));

    let disablePromiseA!: Promise<boolean>;
    act(() => {
      disablePromiseA = result.current.disable("factor-1");
    });
    await waitFor(() => expect(disableMFA).toHaveBeenCalledTimes(1));

    act(() => {
      SessionState.setState({ user: sessionUser("user-b") });
    });
    await waitFor(() => expect(getMFAStatus).toHaveBeenCalledTimes(2));

    // Same factor id, different account: must not inherit A's operation
    // (and its eventual success) nor execute against B implicitly.
    let disableResultB!: boolean;
    await act(async () => {
      disableResultB = await result.current.disable("factor-1");
    });
    expect(disableResultB).toBe(false);
    expect(disableMFA).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveDisableA(true);
    });
    // The operation belonged to account A; in B's context it is not success.
    await expect(disablePromiseA).resolves.toBe(false);
  });

  it("does not deliver an enrollment secret created for the previous account", async () => {
    getMFAStatus.mockResolvedValue(mfaStatus(false));
    checkMFARequired.mockResolvedValue(REQUIRED);
    let resolveEnrollA!: (value: {
      factorId: string;
      qrCode: string;
      secret: string;
    }) => void;
    enrollMFA.mockImplementationOnce(
      () =>
        new Promise<{ factorId: string; qrCode: string; secret: string }>(
          (resolve) => {
            resolveEnrollA = resolve;
          },
        ),
    );
    SessionState.setState({ user: sessionUser("user-a") });

    const { result } = renderHook(() => useMFA());
    await waitFor(() => expect(result.current.isMFAStatusResolved).toBe(true));

    let enrollmentPromise!: Promise<unknown>;
    act(() => {
      enrollmentPromise = result.current.startEnrollment();
    });
    await waitFor(() => expect(enrollMFA).toHaveBeenCalledTimes(1));

    act(() => {
      SessionState.setState({ user: sessionUser("user-b") });
    });

    await act(async () => {
      resolveEnrollA({ factorId: "factor-a", qrCode: "qr-a", secret: "secret-a" });
    });

    await expect(enrollmentPromise).resolves.toBeNull();
  });
});
