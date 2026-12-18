import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAdminGuard } from "./useAdminGuard";

const session = vi.hoisted(() => ({
  activeProfile: null as { id: string } | null,
  isLoading: false,
}));
const canDisplayAction = vi.hoisted(() => vi.fn());

vi.mock("@/core/session", () => ({
  useSessionContext: () => session,
}));
vi.mock(
  "@/core/authorization/services/CapabilityPreviewService",
  () => ({
    CapabilityPreviewService: { canDisplayAction },
  }),
);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useAdminGuard (onda330a)", () => {
  beforeEach(() => {
    session.activeProfile = { id: "profile-a" };
    session.isLoading = false;
    canDisplayAction.mockReset();
  });

  it("libera só após leitura provada do perfil atual", async () => {
    canDisplayAction.mockResolvedValue(true);
    const { result } = renderHook(() => useAdminGuard());

    expect(result.current).toEqual({ canModerate: null, isChecking: true });
    await waitFor(() =>
      expect(result.current).toEqual({ canModerate: true, isChecking: false }),
    );
    expect(canDisplayAction).toHaveBeenCalledWith(
      "profile-a",
      "moderateContent",
      {},
    );
  });

  it("trocar de perfil não herda o canModerate anterior", async () => {
    canDisplayAction.mockResolvedValueOnce(true);
    const { result, rerender } = renderHook(() => useAdminGuard());
    await waitFor(() => expect(result.current.canModerate).toBe(true));

    const pending = deferred<boolean>();
    canDisplayAction.mockReturnValueOnce(pending.promise);
    session.activeProfile = { id: "profile-b" };
    rerender();

    // Sem leitura do novo perfil: verificando, nunca o true herdado.
    expect(result.current).toEqual({ canModerate: null, isChecking: true });

    await act(async () => pending.resolve(false));
    expect(result.current).toEqual({ canModerate: false, isChecking: false });
  });

  it("resposta atrasada do perfil anterior não sobrescreve o atual", async () => {
    const slowA = deferred<boolean>();
    canDisplayAction.mockReturnValueOnce(slowA.promise);
    const { result, rerender } = renderHook(() => useAdminGuard());

    canDisplayAction.mockResolvedValueOnce(false);
    session.activeProfile = { id: "profile-b" };
    rerender();
    await waitFor(() => expect(result.current.canModerate).toBe(false));

    await act(async () => slowA.resolve(true));
    expect(result.current).toEqual({ canModerate: false, isChecking: false });
  });

  it("erro de leitura nega em vez de travar verificando", async () => {
    canDisplayAction.mockRejectedValue(new Error("broker fora do ar"));
    const { result } = renderHook(() => useAdminGuard());

    await waitFor(() =>
      expect(result.current).toEqual({ canModerate: false, isChecking: false }),
    );
  });

  it("erro após troca de perfil não mantém o true anterior", async () => {
    canDisplayAction.mockResolvedValueOnce(true);
    const { result, rerender } = renderHook(() => useAdminGuard());
    await waitFor(() => expect(result.current.canModerate).toBe(true));

    canDisplayAction.mockRejectedValueOnce(new Error("broker fora do ar"));
    session.activeProfile = { id: "profile-b" };
    rerender();

    await waitFor(() =>
      expect(result.current).toEqual({ canModerate: false, isChecking: false }),
    );
  });

  it("sem perfil nega sem consultar; sessão carregando fica verificando", () => {
    session.activeProfile = null;
    const { result, rerender } = renderHook(() => useAdminGuard());
    expect(result.current).toEqual({ canModerate: false, isChecking: false });
    expect(canDisplayAction).not.toHaveBeenCalled();

    session.activeProfile = { id: "profile-a" };
    session.isLoading = true;
    rerender();
    expect(result.current).toEqual({ canModerate: null, isChecking: true });
    expect(canDisplayAction).not.toHaveBeenCalled();
  });
});
