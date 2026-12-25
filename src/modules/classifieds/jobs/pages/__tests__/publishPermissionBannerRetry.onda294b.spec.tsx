import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { PublishPermissionBanner } from "../publicarVaga.chrome";

const unknownMessage =
  "Não foi possível validar as permissões para publicar vagas. Tente novamente.";

describe("PublishPermissionBanner — UNKNOWN com retry (onda 294B)", () => {
  it("UNKNOWN não afirma bloqueio e o botão chama onRetry", async () => {
    const onRetry = vi.fn();
    render(
      <PublishPermissionBanner
        canPublish={false}
        isLoadingPermission={false}
        permissionMessage={unknownMessage}
        retryable
        onRetry={onRetry}
      />,
    );
    expect(
      screen.getByText("Não foi possível validar a permissão"),
    ).toBeTruthy();
    expect(screen.queryByText("Publicação bloqueada")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: /tentar novamente/i }),
    );
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("durante o retry o botão fica desabilitado validando", () => {
    render(
      <PublishPermissionBanner
        canPublish={false}
        isLoadingPermission={false}
        permissionMessage={unknownMessage}
        retryable
        isRetrying
        onRetry={vi.fn()}
      />,
    );
    const button = screen.getByRole("button", { name: /validando/i });
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it("negativa definitiva segue bloqueada e sem retry", () => {
    render(
      <PublishPermissionBanner
        canPublish={false}
        isLoadingPermission={false}
        permissionMessage="Somente perfis do tipo empresa podem publicar vagas."
        retryable={false}
        onRetry={vi.fn()}
      />,
    );
    expect(screen.getByText("Publicação bloqueada")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: /tentar novamente/i }),
    ).toBeNull();
  });
});
