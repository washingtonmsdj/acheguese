import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SponsoredAdCard } from "./SponsoredAdCard";
import type { AdCampaignWithTargets } from "../types";

function campaign(
  overrides: Partial<AdCampaignWithTargets>,
): AdCampaignWithTargets {
  return {
    id: "campaign-1",
    advertiser_name: "Padaria Central",
    title: "Pão francês em destaque",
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

describe("SponsoredAdCard cópia em branco (onda 351A)", () => {
  it("título só com espaços usa o anunciante provado, nunca título vazio", () => {
    render(<SponsoredAdCard campaign={campaign({ title: "   " })} />);

    expect(
      screen.getByRole("article", {
        name: "Anúncio patrocinado: Padaria Central",
      }),
    ).toBeTruthy();
    expect(screen.getByText("Padaria Central")).toBeTruthy();
  });

  it("sem título nem anunciante provados, não ocupa o espaço patrocinado", () => {
    const { container } = render(
      <SponsoredAdCard
        campaign={campaign({ title: "  ", advertiser_name: " " })}
        variant="banner"
      />,
    );

    expect(container.firstChild).toBeNull();
    expect(screen.queryByText("Patrocinado")).toBeNull();
  });

  it("descrição só com espaços é omitida; título e CTA seguem entregues", () => {
    const { container } = render(
      <SponsoredAdCard campaign={campaign({ description: "   " })} />,
    );

    expect(screen.getByText("Pão francês em destaque")).toBeTruthy();
    expect(screen.getByText("Pedir agora")).toBeTruthy();
    const paragraphs = Array.from(container.querySelectorAll("p"));
    expect(paragraphs.every((p) => p.textContent?.trim())).toBe(true);
  });

  it("cópia válida é exibida sem espaços nas pontas", () => {
    render(
      <SponsoredAdCard
        campaign={campaign({
          title: "  Pão francês em destaque  ",
          description: "  Fresquinho todos os dias.  ",
        })}
        variant="compact"
      />,
    );

    expect(
      screen.getByRole("article", {
        name: "Anúncio patrocinado: Pão francês em destaque",
      }),
    ).toBeTruthy();
  });
});
