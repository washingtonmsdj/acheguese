import { describe, expect, it } from "vitest";
import { matchesMotoboyDeliverySearch } from "./AdminMotoboyOperations.search";

const delivery = {
  id: "a1b2c3d4-0000-4000-8000-000000000001",
  recipient_name: "Sebastião Conceição",
  source_id: "loja-9f8e",
  driver_profile_id: "motoboy-77aa",
};
const statusLabel = "Motoboy atribuído";
const sourceLabel = "Gastronomia";

describe("matchesMotoboyDeliverySearch (onda339b)", () => {
  it("acha sem acento e com multi-termo entre campos, em qualquer ordem", () => {
    expect(
      matchesMotoboyDeliverySearch(delivery, statusLabel, sourceLabel, "sebastiao conceicao"),
    ).toBe(true);
    expect(
      matchesMotoboyDeliverySearch(delivery, statusLabel, sourceLabel, "CONCEIÇÃO sebastiao"),
    ).toBe(true);
    expect(
      matchesMotoboyDeliverySearch(delivery, statusLabel, sourceLabel, "sebastiao loja-9f8e"),
    ).toBe(true);
  });

  it("rótulos de status/origem exibidos na tabela são pesquisáveis", () => {
    expect(
      matchesMotoboyDeliverySearch(delivery, statusLabel, sourceLabel, "atribuido"),
    ).toBe(true);
    expect(
      matchesMotoboyDeliverySearch(delivery, statusLabel, sourceLabel, "gastronomia sebastiao"),
    ).toBe(true);
  });

  it("IDs continuam pesquisáveis, inclusive combinados com texto", () => {
    expect(matchesMotoboyDeliverySearch(delivery, statusLabel, sourceLabel, "a1b2c3d4")).toBe(
      true,
    );
    expect(
      matchesMotoboyDeliverySearch(delivery, statusLabel, sourceLabel, "motoboy-77aa sebastiao"),
    ).toBe(true);
  });

  it("termo ausente não casa (AND, não OR)", () => {
    expect(
      matchesMotoboyDeliverySearch(delivery, statusLabel, sourceLabel, "sebastiao inexistente"),
    ).toBe(false);
    expect(matchesMotoboyDeliverySearch(delivery, statusLabel, sourceLabel, "farmácia")).toBe(
      false,
    );
  });

  it("sem termo não filtra; impesquisável não lista tudo; campos nulos tolerados", () => {
    expect(matchesMotoboyDeliverySearch(delivery, statusLabel, sourceLabel, "")).toBe(true);
    expect(matchesMotoboyDeliverySearch(delivery, statusLabel, sourceLabel, "   ")).toBe(true);
    expect(matchesMotoboyDeliverySearch(delivery, statusLabel, sourceLabel, "%%%")).toBe(false);
    expect(matchesMotoboyDeliverySearch(delivery, statusLabel, sourceLabel, "___")).toBe(false);
    const empty = { id: null, recipient_name: null, source_id: null, driver_profile_id: null };
    expect(matchesMotoboyDeliverySearch(empty, null, null, "sebastiao")).toBe(false);
    expect(matchesMotoboyDeliverySearch(empty, null, null, "")).toBe(true);
  });
});
