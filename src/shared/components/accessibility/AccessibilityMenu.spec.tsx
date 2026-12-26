import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { AccessibilityMenu } from "./AccessibilityMenu";
import { AccessibilityTrigger } from "./AccessibilityTrigger";

describe("Acessibilidade para visitante", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.className = "";
  });

  it("abre pelo atalho da tela, aplica na hora e devolve o foco", async () => {
    render(
      <>
        <AccessibilityTrigger className="atalho" />
        <AccessibilityMenu />
      </>,
    );
    const trigger = document.querySelector<HTMLButtonElement>(".atalho")!;
    fireEvent.click(trigger);

    expect(screen.getByRole("dialog", { name: "Acessibilidade" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Grande" }));
    fireEvent.click(screen.getByRole("switch", { name: "Alto contraste" }));

    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
    expect(document.documentElement.classList).toContain("accessibility-font-large");
    expect(document.documentElement.classList).toContain("accessibility-high-contrast");

    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("guarda o pedido feito antes de o painel carregar", () => {
    const { rerender } = render(<AccessibilityTrigger />);
    fireEvent.click(screen.getByRole("button", { name: "Acessibilidade" }));
    rerender(
      <>
        <AccessibilityTrigger />
        <AccessibilityMenu />
      </>,
    );
    expect(screen.getByRole("dialog", { name: "Acessibilidade" })).toBeTruthy();
  });
});
