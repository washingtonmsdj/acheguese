import { describe, expect, it } from "vitest";

import { matchesCategoryFilter } from "./CategoryBusinessPage";
import type { Business } from "@/core/business/types/Business";

function business(partial: Partial<Business>): Business {
  return {
    facilidades: [],
    modos_atendimento: [],
    tem_delivery: false,
    aceita_cartao: false,
    aceita_pix: false,
    is_premium: false,
    is_verified: false,
    ...partial,
  } as Business;
}

const todayKey = [
  "domingo",
  "segunda",
  "terca",
  "quarta",
  "quinta",
  "sexta",
  "sabado",
][new Date().getDay()];

describe("CategoryBusinessPage filtros (onda319a)", () => {
  it("wifi/acessibilidade/online aceitam rotulo gravado, nao so id exato", () => {
    expect(
      matchesCategoryFilter(business({ facilidades: ["Wi-Fi Grátis"] }), "wifi"),
    ).toBe(true);
    expect(
      matchesCategoryFilter(business({ facilidades: ["Acessibilidade"] }), "accessibility"),
    ).toBe(true);
    expect(
      matchesCategoryFilter(
        business({ modos_atendimento: ["Atendimento Online"] }),
        "online",
      ),
    ).toBe(true);
    expect(matchesCategoryFilter(business({ facilidades: [" wifi "] }), "wifi")).toBe(true);
  });

  it("pets e kids filtram pela facilidade do catalogo (id ou rotulo)", () => {
    expect(
      matchesCategoryFilter(business({ facilidades: ["Pet Friendly"] }), "pets"),
    ).toBe(true);
    expect(matchesCategoryFilter(business({ facilidades: ["kids"] }), "kids")).toBe(true);
    expect(matchesCategoryFilter(business({ facilidades: ["Espaço Kids"] }), "kids")).toBe(
      true,
    );
    expect(matchesCategoryFilter(business({}), "pets")).toBe(false);
    expect(matchesCategoryFilter(business({}), "kids")).toBe(false);
  });

  it("24 horas exige horario 24h provado de hoje", () => {
    const allDay = business({
      horario_funcionamento: { [todayKey]: { open: "00:00", close: "23:59" } },
    } as Partial<Business>);
    const normal = business({
      horario_funcionamento: { [todayKey]: { open: "08:00", close: "18:00" } },
    } as Partial<Business>);
    expect(matchesCategoryFilter(allDay, "is24h")).toBe(true);
    expect(matchesCategoryFilter(normal, "is24h")).toBe(false);
    expect(matchesCategoryFilter(business({}), "is24h")).toBe(false);
  });

  it("chave desconhecida nao vira filtro falso que mantem tudo", () => {
    expect(matchesCategoryFilter(business({}), "chave-inexistente")).toBe(false);
  });

  it("filtros existentes seguem valendo", () => {
    expect(matchesCategoryFilter(business({ is_verified: true }), "verified")).toBe(true);
    expect(matchesCategoryFilter(business({ aceita_pix: true }), "acceptsPix")).toBe(true);
    expect(matchesCategoryFilter(business({}), "delivery")).toBe(false);
  });
});
