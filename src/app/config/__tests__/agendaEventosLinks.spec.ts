import { describe, expect, it } from "vitest";

import { NAV_SECTIONS } from "@/app/components/navigation/navigation.config";
import { getActiveSearchProviderBuckets } from "../searchProviderScope";
import { PRODUCT_MODULE_REGISTRY } from "@/shared/config/productModuleRegistry";
import { LAUNCH_URLS } from "@/core/routing/config/territory";

/**
 * events ativo = /agenda do portal (decisao 2026-12-13). O modulo
 * transacional /eventos nao tem rota publica: nenhum link gerado pelo
 * lifecycle pode apontar para ele, e a busca nao pode gerar detalhe morto.
 * Ativar/pausar o modulo continua decisao do dono (registry intocado).
 */
describe("links de eventos apontam para a rota real /agenda", () => {
  it("registry segue ativo (sem decidir ativar/pausar o modulo)", () => {
    expect(PRODUCT_MODULE_REGISTRY.events.status).toBe("active");
  });

  it("nav principal: Eventos -> /agenda, nenhum item -> /eventos", () => {
    const items = NAV_SECTIONS.flatMap((section) => section.items);
    expect(items.find((item) => item.id === "events")?.href).toBe("/agenda");
    expect(items.some((item) => item.href.includes("/eventos"))).toBe(false);
  });

  it("LAUNCH_URLS.events -> /agenda", () => {
    expect(LAUNCH_URLS.events).toBe("/agenda");
  });

  it("busca nao ativa o bucket events (detalhe /eventos/detalhe/:id sem rota)", () => {
    expect(getActiveSearchProviderBuckets()).not.toContain("events");
  });
});
