import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const suspendProfile = vi.fn();
const verifyUser = vi.fn();

vi.mock("@/core/admin/services/AdminUserService", () => ({
  AdminUserService: {
    suspendProfile: (...args: unknown[]) => suspendProfile(...args),
    verifyUser: (...args: unknown[]) => verifyUser(...args),
    unsuspendProfile: vi.fn(),
  },
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import { SuspendUserDialog } from "./SuspendUserDialog";
import { UserActionsCard } from "./UserActionsCard";

function renderDialog(userId = "user-a", userName = "Ana") {
  const onOpenChange = vi.fn();
  const onSuccess = vi.fn();
  const utils = render(
    <SuspendUserDialog
      open
      onOpenChange={onOpenChange}
      userId={userId}
      userName={userName}
      onSuccess={onSuccess}
    />,
  );
  return { ...utils, onOpenChange, onSuccess };
}

describe("SuspendUserDialog (onda 335A)", () => {
  beforeEach(() => {
    suspendProfile.mockReset();
    verifyUser.mockReset();
  });

  it("não fecha (Esc/X/Cancelar) nem edita enquanto a suspensão está em voo; fecha só com ack", async () => {
    let resolveAck!: () => void;
    suspendProfile.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveAck = resolve;
      }),
    );
    const { onOpenChange, onSuccess } = renderDialog();

    fireEvent.change(screen.getByLabelText(/Motivo da suspensão/), {
      target: { value: "spam repetido" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Suspender usuário" }));

    await waitFor(() => expect(suspendProfile).toHaveBeenCalledTimes(1));
    expect(suspendProfile.mock.calls[0][0]).toBe("user-a");
    expect(suspendProfile.mock.calls[0][1]).toBe("spam repetido");

    // Em voo: motivo/duração travados e nenhuma via de fechamento.
    expect(screen.getByLabelText(/Motivo da suspensão/)).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.keyDown(document, { key: "Escape" });
    const closeButton = screen.queryByRole("button", { name: /close/i });
    if (closeButton) fireEvent.click(closeButton);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(onSuccess).not.toHaveBeenCalled();

    resolveAck();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it("falha sem ack mantém diálogo e motivo para corrigir/repetir", async () => {
    suspendProfile.mockRejectedValue(new Error("broker recusou"));
    const { onOpenChange, onSuccess } = renderDialog();

    fireEvent.change(screen.getByLabelText(/Motivo da suspensão/), {
      target: { value: "assédio" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Suspender usuário" }));

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Suspender usuário" }),
      ).not.toBeDisabled(),
    );
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Motivo da suspensão/)).toHaveValue("assédio");
  });

  it("motivo/duração de um usuário não vazam para o próximo", () => {
    const { rerender } = renderDialog("user-a", "Ana");
    fireEvent.change(screen.getByLabelText(/Motivo da suspensão/), {
      target: { value: "motivo só da Ana" },
    });
    fireEvent.click(screen.getByLabelText("30 dias"));

    rerender(
      <SuspendUserDialog
        open
        onOpenChange={vi.fn()}
        userId="user-b"
        userName="Beto"
        onSuccess={vi.fn()}
      />,
    );

    expect(screen.getByLabelText(/Motivo da suspensão/)).toHaveValue("");
    expect(screen.getByRole("button", { name: "Suspender usuário" })).toBeDisabled();
  });

  it("reabrir após fechar sem suspender não reaproveita motivo antigo", () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <SuspendUserDialog
        open
        onOpenChange={onOpenChange}
        userId="user-a"
        userName="Ana"
        onSuccess={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText(/Motivo da suspensão/), {
      target: { value: "rascunho abandonado" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);

    rerender(
      <SuspendUserDialog
        open={false}
        onOpenChange={onOpenChange}
        userId="user-a"
        userName="Ana"
        onSuccess={vi.fn()}
      />,
    );
    rerender(
      <SuspendUserDialog
        open
        onOpenChange={onOpenChange}
        userId="user-a"
        userName="Ana"
        onSuccess={vi.fn()}
      />,
    );
    expect(screen.getByLabelText(/Motivo da suspensão/)).toHaveValue("");
  });

  it("card: verificar em voo trava abrir suspensão e não duplica o envio", async () => {
    let resolveAck!: () => void;
    verifyUser.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveAck = resolve;
      }),
    );
    render(
      <UserActionsCard
        user={{ id: "user-a", name: "Ana", verified: false, suspended: false }}
        onUpdate={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Verificar perfil/ }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Suspender usuário/ })).toBeDisabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: /Verificar perfil/ }));
    expect(verifyUser).toHaveBeenCalledTimes(1);
    resolveAck();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Suspender usuário/ })).not.toBeDisabled(),
    );
  });
});
