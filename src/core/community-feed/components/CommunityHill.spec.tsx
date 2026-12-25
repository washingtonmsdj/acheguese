import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { CommunityHill } from "./CommunityHill";

const subjects = [
  { id: "favor", label: "Ajuda", count: 2 },
  { id: "pergunta", label: "Perguntas", count: 1 },
];

describe("CommunityHill", () => {
  it("não desenha morro sem assunto", () => {
    const { container } = render(
      <CommunityHill subjects={[]} activeId={null} onSelect={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("cada casa abre o assunto e, tocada de novo, volta para tudo", () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <CommunityHill subjects={subjects} activeId={null} onSelect={onSelect} />,
    );
    const house = screen.getByRole("button", { name: "Ajuda: 2" });
    expect(house).toHaveAttribute("aria-pressed", "false");
    expect(house).toHaveAttribute("data-subject", "favor");
    fireEvent.click(house);
    expect(onSelect).toHaveBeenLastCalledWith("favor");

    rerender(
      <CommunityHill subjects={subjects} activeId="favor" onSelect={onSelect} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ajuda: 2" }));
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it("avisa que a conta ainda cresce quando há mais para carregar", () => {
    render(
      <CommunityHill
        subjects={subjects}
        activeId={null}
        onSelect={vi.fn()}
        hasMore
      />,
    );
    expect(screen.getByRole("button", { name: "Ajuda: 2+" })).toBeVisible();
  });
});
