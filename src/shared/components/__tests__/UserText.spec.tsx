import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { UserText } from "../UserText";

describe("UserText", () => {
  it("preserves paragraphs with pre-wrap and break-words", () => {
    const { container } = render(
      <UserText text={"Primeiro paragrafo.\n\nSegundo paragrafo."} />,
    );
    const paragraph = container.querySelector("p");
    expect(paragraph?.className).toContain("whitespace-pre-wrap");
    expect(paragraph?.className).toContain("break-words");
    expect(paragraph?.textContent).toBe(
      "Primeiro paragrafo.\n\nSegundo paragrafo.",
    );
  });

  it("renders https as a safe anchor and javascript: as plain text", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { container } = render(
      <UserText text={"Doe em https://vaquinha.example.org/x\njavascript:alert(1)"} />,
    );

    const anchor = container.querySelector("a");
    expect(anchor).not.toBeNull();
    expect(anchor).toHaveAttribute("href", "https://vaquinha.example.org/x");
    expect(anchor).toHaveAttribute("rel", "noopener noreferrer");
    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(screen.getByText(/javascript:alert\(1\)/)).toBeInTheDocument();

    fireEvent.click(anchor as HTMLAnchorElement);
    expect(open).toHaveBeenCalledWith(
      "https://vaquinha.example.org/x",
      "_blank",
      "noopener,noreferrer",
    );
    open.mockRestore();
  });

  it("renders hostile markup as escaped text", () => {
    const { container } = render(
      <UserText text={'<img src=x onerror="window.__userTextXss=1">'} />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(
      (window as Window & { __userTextXss?: number }).__userTextXss,
    ).toBeUndefined();
  });
});
