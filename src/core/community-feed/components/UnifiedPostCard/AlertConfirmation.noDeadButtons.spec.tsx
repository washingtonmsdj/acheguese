import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AlertConfirmation } from "./AlertConfirmation";

describe("AlertConfirmation sem clique morto", () => {
  it("sem handler real de confirmação, não exibe botão algum e mantém a contagem", () => {
    render(<AlertConfirmation confirmationsCount={3} />);

    expect(screen.queryByRole("button", { name: /confirmar alerta/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /não vi isso|não presenciou/i })).toBeNull();
    expect(screen.getByText(/3 confirmações/i)).toBeVisible();
  });

  it("com handler real, Confirmar chama o handler e Não vi isso não existe", () => {
    const onConfirm = vi.fn();
    render(<AlertConfirmation confirmationsCount={3} onConfirm={onConfirm} />);

    fireEvent.click(screen.getByRole("button", { name: /confirmar alerta/i }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /não vi isso|não presenciou/i })).toBeNull();
  });
});
