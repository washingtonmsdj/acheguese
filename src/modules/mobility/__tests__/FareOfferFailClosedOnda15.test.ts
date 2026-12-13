import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

// Pagamentos onda 15: ofertas (exclusiva/open board/reserva/handoff)
// repassavam suggested_price cru do broker; BuscandoMotoristaPage
// exibia Number(suggestedPrice) cru; read services admin devolviam
// final/suggested/actual crus para quem soma/exibe. Fronteira normaliza
// pelo SSOT fareMoney: inválido vira null (ausência), nunca valor.
describe("fare de oferta/admin fail-closed (onda 15)", () => {
  it("MobilityOfferService normaliza suggestedPrice nas 3 ofertas", () => {
    const src = read("src/core/mobility/services/MobilityOfferService.ts");
    expect(src).toContain("suggestedPrice: parseFareMoney(ride.suggested_price)");
    expect(src).not.toContain("suggestedPrice: ride.suggested_price");
    const types = read("src/core/mobility/types/dispatch.types.ts");
    expect(types).not.toContain("suggestedPrice: number;");
    expect(types).toContain("suggestedPrice: number | null;");
  });

  it("handoff e card não exibem suggestedPrice cru", () => {
    const svc = read("src/core/mobility/services/FailedDeliveryHandoffService.ts");
    expect(svc).toContain("suggestedPrice: parseFareMoney(offer.suggested_price)");
    expect(svc).not.toContain("suggestedPrice: offer.suggested_price");
    const card = read("src/modules/mobility/components/DriverOfferCard.tsx");
    expect(card).toContain(
      "handoff.suggestedPrice != null ? formatBrl(handoff.suggestedPrice)",
    );
    expect(card).toContain("Sem valor");
  });

  it("BuscandoMotoristaPage só exibe preço válido pelo SSOT", () => {
    const page = read("src/modules/mobility/pages/BuscandoMotoristaPage.tsx");
    expect(page).toContain("parseFareMoney(suggestedPrice)");
    expect(page).not.toContain("PRICE_FORMAT(Number(suggestedPrice))");
  });

  it("read services admin normalizam fare na fronteira", () => {
    const realtime = read(
      "src/core/admin/services/AdminMobilityRealtimeRideReadService.ts",
    );
    expect(realtime).toContain("final_price: parseFareMoney(row.final_price)");
    expect(realtime).toContain("suggested_price: parseFareMoney(row.suggested_price)");
    expect(realtime).toContain("actual_fare: parseFareMoney(row.actual_fare)");

    const analytics = read(
      "src/core/admin/services/AdminMobilityAnalyticsReadService.ts",
    );
    expect(analytics).toContain("final_price: parseFareMoney(row.final_price)");
    expect(analytics).toContain("actual_fare: parseFareMoney(row.actual_fare)");

    const motoboy = read("src/core/admin/services/AdminMotoboyReadService.ts");
    expect(motoboy).toContain("suggested_price: parseFareMoney(row.suggested_price)");
  });
});
