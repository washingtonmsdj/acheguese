import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

// Pagamentos onda 14: exibições restantes listadas na onda 13 liam
// fare cru (negativo/NaN/>2 casas exibido/somado; final corrompido
// apagava suggested válido). Tudo pelo SSOT fareMoney.
describe("fare display fail-closed (onda 14)", () => {
  it("histórico/chat/diálogo resolvem final -> suggested pelo SSOT", () => {
    const list = read("src/modules/mobility/components/RideHistoryList.tsx");
    expect(list).toContain("parseFareMoney(ride.final_price)");
    expect(list).not.toContain("formatBrl(ride.final_price ?? 0)");

    const chat = read("src/modules/mobility/components/chat/MobilityChatList.tsx");
    expect(chat).toContain("parseFareMoney(conversation.final_price)");
    expect(chat).toContain("parseFareMoney(conversation.suggested_price)");
    expect(chat).not.toContain("conversation.final_price ?? conversation.suggested_price");

    const dialog = read("src/modules/mobility/components/driver/CompleteRideDialog.tsx");
    expect(dialog).toContain("parseFareMoney(ride?.final_price)");
    expect(dialog).not.toContain("ride?.final_price ?? ride?.suggested_price");
  });

  it("cards do passageiro/perfil só exibem fare válido", () => {
    for (const path of [
      "src/modules/mobility/components/passenger/ActiveRideCard.tsx",
      "src/modules/mobility/components/passenger/PassengerRideHistory.tsx",
      "src/modules/mobility/components/passenger/RideCompletionConfirmation.tsx",
    ]) {
      const src = read(path);
      expect(src).toContain("parseFareMoney(ride.final_price)");
      expect(src).toContain("parseFareMoney(ride.suggested_price)");
      expect(src).not.toContain("ride.final_price ?? ride.suggested_price");
    }
    const profile = read("src/modules/profile/components/ProfileActiveRideCard.tsx");
    expect(profile).toContain("parseFareMoney(ride.final_price)");
    expect(profile).not.toContain("formatBrl(ride.final_price)");
  });

  it("layouts do motorista, MotoboyPage e admin validam suggested_price", () => {
    for (const path of [
      "src/core/mobility/components/driver/DriverDeliveriesLayout.tsx",
      "src/modules/mobility/pages/MotoboyPage.tsx",
      "src/modules/admin/pages/AdminMotoboyOperations.tsx",
    ]) {
      const src = read(path);
      expect(src).toContain("parseFareMoney(delivery.suggested_price)");
      expect(src).not.toContain("formatBrl(delivery.suggested_price)");
      expect(src).not.toContain("delivery.suggested_price.toFixed(2)");
    }
    const rides = read("src/core/mobility/components/driver/DriverRidesLayout.tsx");
    expect(rides).toContain("parseFareMoney(ride.suggested_price)");
    expect(rides).not.toContain("formatBrl(ride.suggested_price)");
  });

  it("hooks somam/resolvem pelo SSOT", () => {
    const history = read("src/modules/mobility/hooks/useRideHistory.ts");
    expect(history).toContain("parseFareMoney(ride.final_price) ?? 0");
    expect(history).toContain("sumFareAmounts(");
    expect(history).not.toContain("ride.final_price ?? 0");

    const dashboard = read("src/core/mobility/hooks/useDriverDashboardBase.ts");
    expect(dashboard).toContain("parseFareMoney(ride.final_price)");
    expect(dashboard).toContain("parseFareMoney(ride.actual_fare)");
    expect(dashboard).not.toContain("ride.final_price ??");
  });
});
