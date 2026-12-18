import { describe, expect, it } from "vitest";
import type { PricingRule } from "@/core/pricing/types";
import {
  buildPricingRulePayload,
  initialPricingRuleForm,
} from "./PricingRuleDialog.model";

const rule: PricingRule = {
  id: "rule-1",
  mode: "motoboy",
  name: "Motoboy padrão",
  baseFare: 5,
  pricePerKm: 2,
  pricePerMinute: 0.5,
  minimumFare: 8,
  maximumFare: 60,
  isActive: true,
  metadata: { commercial_status: "approved" },
};

describe("PricingRuleDialog model (onda 323A)", () => {
  it("limpar o valor máximo gera null explícito, nunca undefined (que manteria o teto antigo)", () => {
    const form = { ...initialPricingRuleForm(rule), maximumFare: "" };
    const payload = buildPricingRulePayload(form, rule);
    expect(payload).not.toBeNull();
    expect(payload?.maximumFare).toBeNull();
    expect("maximumFare" in (payload ?? {})).toBe(true);
  });

  it("valor máximo preenchido é preservado como número", () => {
    const payload = buildPricingRulePayload(initialPricingRuleForm(rule), rule);
    expect(payload?.maximumFare).toBe(60);
    expect(payload?.metadata).toEqual({ commercial_status: "approved" });
  });

  it("criar parte sempre em branco (reset a cada abertura, sem reaproveitar a regra anterior)", () => {
    expect(initialPricingRuleForm(undefined)).toEqual({
      mode: "ride",
      name: "",
      baseFare: "",
      pricePerKm: "",
      pricePerMinute: "",
      minimumFare: "",
      maximumFare: "",
      isActive: true,
    });
  });

  it("editar parte dos valores atuais da regra, inclusive teto ausente como campo vazio", () => {
    const form = initialPricingRuleForm({ ...rule, maximumFare: null });
    expect(form.name).toBe("Motoboy padrão");
    expect(form.maximumFare).toBe("");
    expect(form.minimumFare).toBe("8");
  });

  it("nome só com espaços é inválido e nome válido é aparado", () => {
    const base = initialPricingRuleForm(rule);
    expect(buildPricingRulePayload({ ...base, name: "   " }, rule)).toBeNull();
    expect(
      buildPricingRulePayload({ ...base, name: "  Nova  " }, rule)?.name,
    ).toBe("Nova");
  });

  it("criação sem teto também envia null e metadata provisória", () => {
    const form = {
      ...initialPricingRuleForm(undefined),
      name: "Corrida",
      baseFare: "5",
      pricePerKm: "2",
      pricePerMinute: "0.5",
      minimumFare: "8",
    };
    const payload = buildPricingRulePayload(form, undefined);
    expect(payload?.maximumFare).toBeNull();
    expect(payload?.metadata).toEqual({ commercial_status: "provisional" });
  });
});
