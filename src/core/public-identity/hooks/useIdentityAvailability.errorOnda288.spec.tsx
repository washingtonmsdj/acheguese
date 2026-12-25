/**
 * Onda 288A — erro de verificação de disponibilidade ≠ ocupado ≠ livre.
 *
 * Antes: o hook engolia a falha e devolvia null. O primeiro acesso lia
 * null como "Este @usuário não está disponível" (erro virando ocupado)
 * e o cadastro lia como "sem impedimento" (erro virando silêncio).
 * Agora a falha é resultado explícito status 'error'.
 */
import { act, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { IdentityAvailabilityBadge } from "@/core/public-identity/components/IdentityAvailabilityBadge";
import { IDENTITY_MESSAGES } from "@/core/public-identity/domain/messages";
import { PublicIdentityService } from "@/core/public-identity/services/PublicIdentityService";
import { useIdentityAvailability } from "./useIdentityAvailability";

vi.mock("@/core/public-identity/services/PublicIdentityService", () => ({
  PublicIdentityService: { checkAvailability: vi.fn() },
}));

const checkAvailability = vi.mocked(PublicIdentityService.checkAvailability);

describe("useIdentityAvailability — erro honesto (onda 288A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("falha de rede vira status 'error' com mensagem de infra, nunca 'taken'", async () => {
    checkAvailability.mockRejectedValueOnce(new Error("rede"));
    const { result } = renderHook(() =>
      useIdentityAvailability({ entityType: "profile" }),
    );

    let returned: Awaited<ReturnType<typeof result.current.check>> = null;
    await act(async () => {
      returned = await result.current.check("ana");
    });

    expect(returned?.status).toBe("error");
    expect(returned?.identifier).toBe("ana");
    expect(result.current.result?.status).toBe("error");
    expect(result.current.result?.message).toBe(IDENTITY_MESSAGES.infra_error);
    expect(result.current.isChecking).toBe(false);
  });

  it("badge declara o erro de verificação em vez de ocupado/disponível", () => {
    render(
      <IdentityAvailabilityBadge
        result={{
          status: "error",
          identifier: "ana",
          message: IDENTITY_MESSAGES.infra_error,
        }}
        isChecking={false}
      />,
    );
    expect(screen.getByText(IDENTITY_MESSAGES.infra_error)).toBeTruthy();
  });
});
