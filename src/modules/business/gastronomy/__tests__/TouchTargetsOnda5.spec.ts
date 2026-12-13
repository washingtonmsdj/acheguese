import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

const BUSINESS_SECTIONS =
  "src/modules/business/gastronomy/pages/landing/components/BusinessSections.tsx";
const DESTINATION_GATE =
  "src/modules/business/gastronomy/pages/landing/components/DeliveryDestinationGate.tsx";
const SECTION_CAROUSEL =
  "src/modules/business/gastronomy/components/BusinessSectionCarousel.tsx";
const PREMIUM_PAGE =
  "src/modules/business/gastronomy/pages/GastronomyPremiumDetailPage.tsx";

describe("travas de fonte — botões das seções de empresas da landing (onda 5)", () => {
  it("BusinessSections: botão de ativar localização tem 44px, sem h-8 nem size sm", () => {
    const source = read(BUSINESS_SECTIONS);
    expect(source).not.toContain("h-8");
    expect(source).not.toContain('size="sm"');
    expect(source).toContain("h-11 min-h-[44px] rounded-full px-4 text-xs");
    expect(source).toContain("Ativar localização");
  });

  it("DeliveryDestinationGate: botão de usar localização tem 44px, sem h-8 nem size sm", () => {
    const source = read(DESTINATION_GATE);
    expect(source).not.toContain("h-8");
    expect(source).not.toContain('size="sm"');
    expect(source).toContain("mt-3 h-11 min-h-[44px] rounded-full px-4 text-xs");
    expect(source).toContain("Usar localização agora");
  });

  it("BusinessSectionCarousel: paginação Anterior/Próximos tem 44px, sem h-8 nem size sm", () => {
    const source = read(SECTION_CAROUSEL);
    expect(source).not.toContain("h-8");
    expect(source).not.toContain('size="sm"');
    expect(source.match(/min-h-\[44px\]/g)).toHaveLength(2);
    expect(source).toContain('aria-label="Ver restaurantes anteriores"');
    expect(source).toContain('aria-label="Ver proximos restaurantes"');
  });
});

describe("travas de fonte — carrinho lateral do premium (onda 5)", () => {
  const source = read(PREMIUM_PAGE);
  const asideStart = source.indexOf("<aside");
  const aside = source.slice(asideStart, source.indexOf("</aside>", asideStart));

  it("o carrinho é o aside da página premium", () => {
    expect(asideStart).toBeGreaterThan(-1);
    expect(aside).toContain("Carrinho");
  });

  it("botão Remover de cada linha tem 44px de altura mínima, sem size sm", () => {
    expect(aside).toContain('className="min-h-[44px] px-3"');
    expect(aside).not.toContain('size="sm"');
    expect(aside).toContain("Remover ${line.name} do carrinho");
  });

  it("Limpar carrinho e Finalizar pedido têm 44px de altura mínima", () => {
    expect(aside).toContain(
      '<Button variant="outline" className="min-h-[44px] w-full" onClick={clearCart}>',
    );
    expect(aside).toContain("min-h-[44px] w-full bg-[hsl(var(--warning))]");
    expect(aside).toContain("Finalizar pedido");
  });
});
