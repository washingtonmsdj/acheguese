import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SponsoredAdCard } from "./SponsoredAdCard";
import type { AdCampaignWithTargets } from "../types";

function campaign(overrides: Partial<AdCampaignWithTargets>): AdCampaignWithTargets {
  return {
    id: "campaign-1",
    advertiser_name: "Padaria Central",
    title: "Pao frances em destaque",
    description: "Fresquinho todos os dias para o bairro.",
    cta_label: "Pedir agora",
    cta_url: "https://empresa.example/pedir",
    status: "active",
    placement_key: "sidebar_widget",
    created_at: "2026-07-09T00:00:00.000Z",
    updated_at: "2026-07-09T00:00:00.000Z",
    targets: [],
    ...overrides,
  };
}

describe("SponsoredAdCard imagem quebrada (onda 318A)", () => {
  it("remove a imagem que falhou no card, mantendo titulo e CTA", () => {
    render(
      <SponsoredAdCard
        campaign={campaign({ image_url: "https://cdn.example/quebrada.jpg" })}
      />,
    );

    fireEvent.error(screen.getByRole("img"));

    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("Pao frances em destaque")).toBeTruthy();
    expect(screen.getByText("Pedir agora")).toBeTruthy();
  });

  it("remove a imagem que falhou no banner", () => {
    render(
      <SponsoredAdCard
        variant="banner"
        campaign={campaign({ image_url: "https://cdn.example/quebrada.jpg" })}
      />,
    );

    fireEvent.error(screen.getByRole("img"));

    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("Pao frances em destaque")).toBeTruthy();
  });

  it("falha de uma campanha nao esconde a imagem da proxima no mesmo card", () => {
    const { rerender } = render(
      <SponsoredAdCard
        campaign={campaign({ image_url: "https://cdn.example/quebrada.jpg" })}
      />,
    );
    fireEvent.error(screen.getByRole("img"));
    expect(screen.queryByRole("img")).toBeNull();

    rerender(
      <SponsoredAdCard
        campaign={campaign({
          id: "campaign-2",
          title: "Outra empresa",
          image_url: "https://cdn.example/boa.jpg",
        })}
      />,
    );

    expect(screen.getByRole("img").getAttribute("src")).toBe(
      "https://cdn.example/boa.jpg",
    );
  });

  it("image_url so com espacos nao renderiza imagem quebrada", () => {
    render(<SponsoredAdCard campaign={campaign({ image_url: "   " })} />);

    expect(screen.queryByRole("img")).toBeNull();
  });
});
