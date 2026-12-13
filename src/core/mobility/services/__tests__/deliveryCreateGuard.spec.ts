import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  DELIVERY_CREATE_WRONG_SOURCE_MESSAGE,
  resolveDeliveryCreateBlock,
} from "@/modules/mobility/hooks/deliveryActionGuard";

describe("entregas: portao de origem na criacao via useMotoboy/useDelivery (mobilidade-entregas onda7)", () => {
  it("libera criacao cuja origem do payload e exatamente a origem do hook", () => {
    expect(
      resolveDeliveryCreateBlock("business", "biz1", "business", "biz1"),
    ).toBeNull();
    expect(
      resolveDeliveryCreateBlock("gastronomy", "order1", "gastronomy", "order1"),
    ).toBeNull();
    expect(
      resolveDeliveryCreateBlock("passenger", undefined, "passenger", undefined),
    ).toBeNull();
    // string vazia conta como ausencia dos dois lados
    expect(
      resolveDeliveryCreateBlock("passenger", "", "passenger", undefined),
    ).toBeNull();
  });

  it("bloqueia payload com tipo de origem diferente do contexto do hook", () => {
    expect(
      resolveDeliveryCreateBlock("gastronomy", "order1", "business", "biz1"),
    ).toBe(DELIVERY_CREATE_WRONG_SOURCE_MESSAGE);
    expect(
      resolveDeliveryCreateBlock("business", "biz1", "passenger", undefined),
    ).toBe(DELIVERY_CREATE_WRONG_SOURCE_MESSAGE);
  });

  it("bloqueia payload com id de origem diferente, ausente ou inventado", () => {
    // outra empresa / outro pedido
    expect(
      resolveDeliveryCreateBlock("business", "outra", "business", "biz1"),
    ).toBe(DELIVERY_CREATE_WRONG_SOURCE_MESSAGE);
    // hook declara a origem e o payload omite: a entrega nasceria orfa
    // do contexto que a lista/tracking deste hook recorta
    expect(
      resolveDeliveryCreateBlock("gastronomy", undefined, "gastronomy", "order1"),
    ).toBe(DELIVERY_CREATE_WRONG_SOURCE_MESSAGE);
    // hook sem origem (passageiro) e payload atribui a uma empresa
    expect(
      resolveDeliveryCreateBlock("passenger", "biz1", "passenger", undefined),
    ).toBe(DELIVERY_CREATE_WRONG_SOURCE_MESSAGE);
  });

  it("fiacao: createDelivery confere a origem antes de cotar e de criar", () => {
    const hook = readFileSync(
      "src/modules/mobility/hooks/useDelivery.ts",
      "utf8",
    );
    expect(hook).toContain("resolveDeliveryCreateBlock");
    const createAt = hook.indexOf("const createDelivery");
    expect(createAt).toBeGreaterThan(-1);
    const blockAt = hook.indexOf("resolveDeliveryCreateBlock(", createAt);
    expect(blockAt).toBeGreaterThan(createAt);
    // O portao roda ANTES da cotacao de preco e da criacao no servico:
    // origem divergente nao cota nem cria nada.
    const quoteAt = hook.indexOf("MobilityPriceQuoteService.issue", createAt);
    const serviceAt = hook.indexOf(
      "RideOperationalService.createDelivery",
      createAt,
    );
    expect(quoteAt).toBeGreaterThan(blockAt);
    expect(serviceAt).toBeGreaterThan(blockAt);
  });

  it("fiacao: useMotoboy expoe as acoes guardadas do useDelivery, sem atalho proprio", () => {
    const motoboy = readFileSync(
      "src/modules/mobility/hooks/useMotoboy.ts",
      "utf8",
    );
    // Nenhum servico operacional direto: toda acao do motoboy e a do
    // useDelivery (portao das acoes da onda 6 + portao de criacao).
    expect(motoboy).not.toContain("RideOperationalService");
    expect(motoboy).toContain("requestDelivery: delivery.createDelivery");
    for (const action of [
      "cancelDelivery: delivery.cancelDelivery",
      "confirmPickup: delivery.confirmPickup",
      "startDelivery: delivery.startDelivery",
      "confirmDelivery: delivery.confirmDelivery",
      "failDelivery: delivery.failDelivery",
    ]) {
      expect(motoboy, action).toContain(action);
    }
  });
});
