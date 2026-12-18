import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SessionState } from "@/core/session/state/SessionState";
import type { User } from "@/core/session/types";

const getLinkedProviders = vi.fn();

vi.mock("@/core/auth/services/AuthIdentityService", () => ({
  AuthIdentityService: {
    getLinkedProviders: () => getLinkedProviders(),
  },
}));

import { useLinkedAuthProviders } from "./useLinkedAuthProviders";

function sessionUser(id: string): User {
  return {
    id,
    email: `${id}@example.com`,
    emailConfirmed: true,
    createdAt: "2026-12-18T00:00:00.000Z",
  };
}

const PROVIDERS_A = {
  providers: ["email", "google"],
  hasPassword: true,
  hasGoogle: true,
};
const PROVIDERS_B = {
  providers: ["google"],
  hasPassword: false,
  hasGoogle: true,
};

describe("useLinkedAuthProviders account binding", () => {
  beforeEach(() => {
    getLinkedProviders.mockReset();
    SessionState.clear();
  });

  afterEach(() => {
    act(() => {
      SessionState.clear();
    });
  });

  it("clears the previous account providers and refetches when the session user changes", async () => {
    getLinkedProviders
      .mockResolvedValueOnce(PROVIDERS_A)
      .mockResolvedValueOnce(PROVIDERS_B);
    SessionState.setState({ user: sessionUser("user-a") });

    const { result } = renderHook(() => useLinkedAuthProviders());
    await waitFor(() => expect(result.current.isResolved).toBe(true));
    expect(result.current.hasPassword).toBe(true);

    act(() => {
      SessionState.setState({ user: sessionUser("user-b") });
    });

    // Never present account A's methods as account B's while B loads.
    expect(result.current.isResolved).toBe(false);
    expect(result.current.providers).toEqual([]);
    expect(result.current.hasPassword).toBe(false);

    await waitFor(() => expect(result.current.isResolved).toBe(true));
    expect(result.current.providers).toEqual(["google"]);
    expect(result.current.hasPassword).toBe(false);
    expect(getLinkedProviders).toHaveBeenCalledTimes(2);
  });

  it("discards an in-flight response that resolves after the account changed", async () => {
    let resolveA!: (value: typeof PROVIDERS_A) => void;
    getLinkedProviders
      .mockImplementationOnce(
        () =>
          new Promise<typeof PROVIDERS_A>((resolve) => {
            resolveA = resolve;
          }),
      )
      .mockResolvedValueOnce(PROVIDERS_B);
    SessionState.setState({ user: sessionUser("user-a") });

    const { result } = renderHook(() => useLinkedAuthProviders());
    await waitFor(() => expect(getLinkedProviders).toHaveBeenCalledTimes(1));

    act(() => {
      SessionState.setState({ user: sessionUser("user-b") });
    });
    await waitFor(() => expect(result.current.isResolved).toBe(true));
    expect(result.current.hasPassword).toBe(false);

    await act(async () => {
      resolveA(PROVIDERS_A);
    });

    expect(result.current.providers).toEqual(["google"]);
    expect(result.current.hasPassword).toBe(false);
  });

  it("clears resolved providers on logout instead of keeping them published", async () => {
    getLinkedProviders.mockResolvedValueOnce(PROVIDERS_A);
    SessionState.setState({ user: sessionUser("user-a") });

    const { result } = renderHook(() => useLinkedAuthProviders());
    await waitFor(() => expect(result.current.isResolved).toBe(true));

    act(() => {
      SessionState.clear();
    });

    expect(result.current.isResolved).toBe(false);
    expect(result.current.providers).toEqual([]);
    expect(result.current.hasPassword).toBe(false);
    expect(result.current.hasGoogle).toBe(false);
    expect(getLinkedProviders).toHaveBeenCalledTimes(1);
  });
});
