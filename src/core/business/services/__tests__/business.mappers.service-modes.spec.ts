import { describe, expect, it } from "vitest";
import type { BusinessDataWithProfiles } from "../../types";
import { mapBusinessDataToBusiness, toBusinessData } from "../business.mappers";

function businessWithMetadata(metadata: unknown): BusinessDataWithProfiles {
  return {
    id: "bd-1",
    profile_id: "profile-1",
    business_name: "Empresa",
    metadata,
  } as unknown as BusinessDataWithProfiles;
}

describe("business.mappers modos de atendimento (Central)", () => {
  it("ausencia nao vira presencial inventado", () => {
    for (const metadata of [
      undefined,
      {},
      { modos_atendimento: [] },
      { modos_atendimento: "presencial" },
      { modos_atendimento: ["", "  "] },
      { tem_delivery: false },
      // Flag corrompido: string "false" e truthy e antes inventava
      // presencial+delivery.
      { tem_delivery: "false" },
    ]) {
      const business = mapBusinessDataToBusiness(businessWithMetadata(metadata));
      expect(business.modos_atendimento).toEqual([]);
      expect(business.tem_delivery).toBe(false);
    }
  });

  it("flag legado so prova delivery, sem presencial junto", () => {
    const business = mapBusinessDataToBusiness(
      businessWithMetadata({ tem_delivery: true }),
    );
    expect(business.modos_atendimento).toEqual(["delivery"]);
    expect(business.tem_delivery).toBe(true);
  });

  it("lista declarada e a fonte: flag conflitante nao promete nem nega", () => {
    const semDelivery = mapBusinessDataToBusiness(
      businessWithMetadata({
        modos_atendimento: ["presencial"],
        tem_delivery: true,
      }),
    );
    expect(semDelivery.modos_atendimento).toEqual(["presencial"]);
    expect(semDelivery.tem_delivery).toBe(false);

    const comDelivery = mapBusinessDataToBusiness(
      businessWithMetadata({
        modos_atendimento: ["delivery"],
        tem_delivery: false,
      }),
    );
    expect(comDelivery.modos_atendimento).toEqual(["delivery"]);
    expect(comDelivery.tem_delivery).toBe(true);
  });

  it("canoniza rotulo/variante, deduplica e preserva texto declarado", () => {
    const business = mapBusinessDataToBusiness(
      businessWithMetadata({
        modos_atendimento: ["Delivery", "delivery", " Atendimento Online ", "voo"],
      }),
    );
    expect(business.modos_atendimento).toEqual(["delivery", "online", "voo"]);
    expect(business.tem_delivery).toBe(true);
  });

  it("escrita: modos declarados derivam tem_delivery e canonizam", () => {
    const record = toBusinessData({
      modos_atendimento: ["Atendimento Presencial", "presencial"],
      tem_delivery: true,
    });
    expect(record.metadata).toMatchObject({
      modos_atendimento: ["presencial"],
      tem_delivery: false,
    });

    const soFlag = toBusinessData({ tem_delivery: true });
    expect(soFlag.metadata).toMatchObject({ tem_delivery: true });
    expect(soFlag.metadata).not.toHaveProperty("modos_atendimento");
  });
});
