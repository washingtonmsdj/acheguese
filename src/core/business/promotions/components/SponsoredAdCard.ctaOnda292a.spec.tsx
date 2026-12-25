import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SponsoredAdCard } from "./SponsoredAdCard";
import type { AdCampaignWithTargets } from "../types";

function campaign(overrides: Partial<AdCampaignWithTargets>): AdCampaignWithTargets {
  return {
    id: "campaign-1",
    advertiser_name: "Padaria Central",
    title: "Pao frances em destaque",
    description: "Fresquinho todos os dias para o bairro.",
    cta_label: "Pedir agora",
    status: "active",
    placement_key: "sidebar_widget",
    created_at: "2026-07-09T00:00:00.000Z",
    updated_at: "2026-07-09T00:00:00.000Z",
    targets: [],
    ...overrides,
  };
}

describe("SponsoredAdCard CTA (onda 292A)", () => {
  const openSpy = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("open", openSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens an approved external https CTA in a new tab and tracks the click", () => {
    const onAdClick = vi.fn();
    render(
      <SponsoredAdCard
        campaign={campaign({ cta_url: "https://empresa.example/pedir" })}
        onAdClick={onAdClick}
      />,
    );

    fireEvent.click(screen.getByRole("article"));

    expect(openSpy).toHaveBeenCalledWith(
      "https://empresa.example/pedir",
      "_blank",
      "noopener,noreferrer",
    );
    expect(onAdClick).toHaveBeenCalledWith(
      "campaign-1",
      "https://empresa.example/pedir",
    );
  });

  it("keeps opening an internal CTA path", () => {
    render(
      <SponsoredAdCard
        campaign={campaign({
          cta_label: "Ver empresa",
          cta_url: "/ba/salvador/pituba/empresas/padaria-central",
        })}
      />,
    );

    fireEvent.click(screen.getByRole("article"));

    expect(openSpy).toHaveBeenCalledWith(
      "/ba/salvador/pituba/empresas/padaria-central",
      "_blank",
      "noopener,noreferrer",
    );
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html;base64,PHNjcmlwdD4=",
    "//evil.example/phish",
    "https://user:pass@empresa.example/",
    "empresa.example/pedir",
  ])("does not render or open unsafe CTA %s, and does not track a click", (ctaUrl) => {
    const onAdClick = vi.fn();
    render(
      <SponsoredAdCard campaign={campaign({ cta_url: ctaUrl })} onAdClick={onAdClick} />,
    );

    expect(screen.queryByText("Pedir agora")).toBeNull();
    fireEvent.click(screen.getByRole("article"));
    expect(openSpy).not.toHaveBeenCalled();
    expect(onAdClick).not.toHaveBeenCalled();
  });

  it("does not track a click when the campaign has no CTA", () => {
    const onAdClick = vi.fn();
    render(
      <SponsoredAdCard
        campaign={campaign({ cta_label: null, cta_url: null })}
        onAdClick={onAdClick}
      />,
    );

    fireEvent.click(screen.getByRole("article"));

    expect(openSpy).not.toHaveBeenCalled();
    expect(onAdClick).not.toHaveBeenCalled();
  });
});
