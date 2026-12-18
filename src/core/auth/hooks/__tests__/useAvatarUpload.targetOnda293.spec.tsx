import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  uploadAvatar: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { uploadAvatar: mocks.uploadAvatar },
}));

// Sessão com perfil de empresa ativo: o hub da conta exibe o perfil
// pessoal, então inferir o alvo da sessão gravaria a foto na empresa.
vi.mock("@/core/session", () => ({
  useSessionContext: () => ({ activeProfile: { id: "business-1" } }),
}));

vi.mock("@/shared/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

vi.mock("@/shared/utils/errorTracking", () => ({
  trackError: vi.fn(),
}));

import { useAvatarUpload } from "../useAvatarUpload";

const file = new File(["x"], "foto.png", { type: "image/png" });

describe("useAvatarUpload: alvo explícito, nunca o perfil ativo da sessão (onda 293A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.uploadAvatar.mockResolvedValue("media://avatar-1");
  });

  it("grava no perfil exibido (pessoal), não no ativo da sessão (empresa)", async () => {
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useAvatarUpload(onSuccess));

    let ok = false;
    await act(async () => {
      ok = await result.current.uploadAvatar(file, "personal-1");
    });

    expect(ok).toBe(true);
    expect(mocks.uploadAvatar).toHaveBeenCalledTimes(1);
    expect(mocks.uploadAvatar).toHaveBeenCalledWith("personal-1", file);
    expect(onSuccess).toHaveBeenCalledWith("media://avatar-1");
  });

  it("sem perfil alvo identificado, não grava em perfil nenhum", async () => {
    const { result } = renderHook(() => useAvatarUpload());

    let ok = true;
    await act(async () => {
      ok = await result.current.uploadAvatar(file, null);
    });

    expect(ok).toBe(false);
    expect(mocks.uploadAvatar).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive" }),
    );
  });
});
