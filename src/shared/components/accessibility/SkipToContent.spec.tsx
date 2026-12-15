import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SkipToContent } from "./SkipToContent";

function stubReducedMotion(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  );
}

describe("SkipToContent", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("foca o alvo declarado pela pagina antes do main-content do layout", async () => {
    stubReducedMotion(false);
    const scroll = vi
      .spyOn(HTMLElement.prototype, "scrollIntoView")
      .mockImplementation(() => undefined);
    render(
      <>
        <SkipToContent />
        <main id="main-content" tabIndex={-1}>layout</main>
        <main id="pt-content" tabIndex={-1} data-skip-target>portal</main>
      </>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Pular para o conteúdo principal" }),
    );

    expect(document.activeElement?.id).toBe("pt-content");
    expect(scroll).toHaveBeenCalledWith({ behavior: "smooth" });
  });

  it("sem main-content, foca o primeiro main e o torna focavel sem rolagem suave", async () => {
    stubReducedMotion(true);
    const scroll = vi
      .spyOn(HTMLElement.prototype, "scrollIntoView")
      .mockImplementation(() => undefined);
    render(
      <>
        <SkipToContent />
        <main>admin</main>
      </>,
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Pular para o conteúdo principal" }),
    );

    const main = screen.getByRole("main");
    expect(document.activeElement).toBe(main);
    expect(main.getAttribute("tabindex")).toBe("-1");
    expect(scroll).toHaveBeenCalledWith({ behavior: "auto" });
  });
});
