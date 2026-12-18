import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import BusinessSEO from "./BusinessSEO";

vi.mock("react-helmet-async", () => ({
  Helmet: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
}));

function renderSeo(latitude?: number, longitude?: number) {
  return render(
    <BusinessSEO
      name="Padaria do Bairro"
      description="Pães artesanais"
      url="https://achegue-se.example/ba/salvador/pituba/empresas/padaria-do-bairro"
      latitude={latitude}
      longitude={longitude}
    />,
  );
}

function geoEvidence(container: HTMLElement) {
  const scripts = Array.from(
    container.querySelectorAll('script[type="application/ld+json"]'),
  ).map((script) => script.textContent ?? "");
  return {
    schemaHasGeo: scripts.some((text) => text.includes('"GeoCoordinates"')),
    latitudeMeta: container.querySelector(
      'meta[property="place:location:latitude"]',
    )?.getAttribute("content"),
    longitudeMeta: container.querySelector(
      'meta[property="place:location:longitude"]',
    )?.getAttribute("content"),
  };
}

describe("BusinessSEO — coordenada só como par provado (onda 317A)", () => {
  it("publica par real no schema e nos metas", () => {
    const { container } = renderSeo(-13.003, -38.458);
    expect(geoEvidence(container)).toEqual({
      schemaHasGeo: true,
      latitudeMeta: "-13.003",
      longitudeMeta: "-38.458",
    });
  });

  it("um eixo zero sozinho é lugar real e publica", () => {
    const { container } = renderSeo(0, -38.458);
    expect(geoEvidence(container).schemaHasGeo).toBe(true);
    expect(geoEvidence(container).latitudeMeta).toBe("0");
  });

  it("sentinela (0,0) não vira localização da empresa", () => {
    const { container } = renderSeo(0, 0);
    expect(geoEvidence(container)).toEqual({
      schemaHasGeo: false,
      latitudeMeta: undefined,
      longitudeMeta: undefined,
    });
  });

  it("meio-par não publica meta sozinho", () => {
    const onlyLatitude = renderSeo(-13.003, undefined);
    expect(geoEvidence(onlyLatitude.container)).toEqual({
      schemaHasGeo: false,
      latitudeMeta: undefined,
      longitudeMeta: undefined,
    });
    onlyLatitude.unmount();

    const onlyLongitude = renderSeo(undefined, -38.458);
    expect(geoEvidence(onlyLongitude.container)).toEqual({
      schemaHasGeo: false,
      latitudeMeta: undefined,
      longitudeMeta: undefined,
    });
  });

  it("fora de faixa ou não-finito não publica nem o eixo válido", () => {
    for (const [latitude, longitude] of [
      [999, -38.458],
      [-13.003, 999],
      [Number.NaN, -38.458],
      [-13.003, Number.POSITIVE_INFINITY],
    ] as const) {
      const { container, unmount } = renderSeo(latitude, longitude);
      expect(geoEvidence(container)).toEqual({
        schemaHasGeo: false,
        latitudeMeta: undefined,
        longitudeMeta: undefined,
      });
      unmount();
    }
  });
});
