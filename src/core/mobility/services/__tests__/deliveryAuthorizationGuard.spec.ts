import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  DELIVERY_CREATE_WRONG_AUTHORIZATION_MESSAGE,
  resolveDeliveryAuthorizationBlock,
  resolveEffectiveAuthorizationSourceId,
} from "@/core/mobility/services/deliveryActionGuard";

describe("entregas: portao da autoridade na criacao (mobilidade-entregas onda8)", () => {
  it("sem autoridade declarada no hook, nao bloqueia: fluxos de hoje preservados", () => {
    // avulsa da empresa via CreateDeliveryModal: payload sem
    // autoridade, broker cai no fallback (sourceId = empresa)
    expect(resolveDeliveryAuthorizationBlock(undefined, undefined)).toBeNull();
    expect(resolveDeliveryAuthorizationBlock("", null)).toBeNull();
    // fluxo de pedido documentado sem declarar no hook: payload traz
    // a empresa e o cliente nao tem como julga-la sem a declaracao
    expect(resolveDeliveryAuthorizationBlock("biz1", undefined)).toBeNull();
    // passageiro: o broker ignora o campo
    expect(resolveDeliveryAuthorizationBlock("qualquer", undefined)).toBeNull();
  });

  it("autoridade declarada: payload igual ou ausente libera", () => {
    expect(resolveDeliveryAuthorizationBlock("biz1", "biz1")).toBeNull();
    // payload sem autoridade: o hook preenche com a declarada
    expect(resolveDeliveryAuthorizationBlock(undefined, "biz1")).toBeNull();
    expect(resolveDeliveryAuthorizationBlock("", "biz1")).toBeNull();
    // espacos ao redor nao mudam a identidade
    expect(resolveDeliveryAuthorizationBlock(" biz1 ", "biz1")).toBeNull();
  });

  it("autoridade declarada: payload com autoridade de outro contexto bloqueia", () => {
    expect(resolveDeliveryAuthorizationBlock("outra-empresa", "biz1")).toBe(
      DELIVERY_CREATE_WRONG_AUTHORIZATION_MESSAGE,
    );
    expect(resolveDeliveryAuthorizationBlock("biz1", "outra-empresa")).toBe(
      DELIVERY_CREATE_WRONG_AUTHORIZATION_MESSAGE,
    );
  });

  it("autoridade efetiva: payload vence, hook preenche, nenhum dos dois = undefined", () => {
    expect(resolveEffectiveAuthorizationSourceId("biz1", "biz1")).toBe("biz1");
    expect(resolveEffectiveAuthorizationSourceId("biz1", undefined)).toBe(
      "biz1",
    );
    expect(resolveEffectiveAuthorizationSourceId(undefined, "biz1")).toBe(
      "biz1",
    );
    expect(resolveEffectiveAuthorizationSourceId("", "biz1")).toBe("biz1");
    expect(resolveEffectiveAuthorizationSourceId(undefined, undefined)).toBe(
      undefined,
    );
    expect(resolveEffectiveAuthorizationSourceId("", " ")).toBeUndefined();
  });

  it("fiacao: createDelivery confere a autoridade antes de cotar e envia a efetiva", () => {
    const hook = readFileSync("src/modules/mobility/hooks/useDelivery.ts", "utf8");
    const createAt = hook.indexOf("const createDelivery");
    expect(createAt).toBeGreaterThan(-1);

    const blockAt = hook.indexOf("resolveDeliveryAuthorizationBlock(", createAt);
    expect(blockAt).toBeGreaterThan(createAt);
    const quoteAt = hook.indexOf("MobilityPriceQuoteService.issue", createAt);
    const serviceAt = hook.indexOf("RideOperationalService.createDelivery", createAt);
    expect(quoteAt).toBeGreaterThan(blockAt);
    expect(serviceAt).toBeGreaterThan(blockAt);

    // O servico recebe a autoridade EFETIVA (payload ?? declarada),
    // nunca o campo cru do payload.
    expect(hook).toContain("resolveEffectiveAuthorizationSourceId(");
    expect(hook).not.toContain("authorizationSourceId: data.authorizationSourceId");
  });

  it("fiacao: useMotoboy declara a autoridade e repassa ao useDelivery", () => {
    const motoboy = readFileSync(
      "src/modules/mobility/hooks/useMotoboy.ts",
      "utf8",
    );
    expect(motoboy).toContain("authorizationSourceId?: string");
    expect(motoboy).toContain(
      "useDelivery(sourceType, sourceId, authorizationSourceId)",
    );
    expect(motoboy).not.toContain("RideOperationalService");
  });
});
