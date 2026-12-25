import { describe, expect, it } from "vitest";

import { NAV_SECTIONS } from "@/app/components/navigation/navigation.config";
import { LAUNCH_URLS } from "@/core/routing/config/territory";
import { AGENDA_PUBLIC_PATH } from "@/shared/config/moduleSlugs";

/**
 * Eventos vivos = agenda do portal. Nenhuma rota /eventos (standalone ou
 * territorial) esta montada na arvore ativa; superficies vivas que linkam
 * eventos tem de apontar para /agenda, nunca derivar do slug do modulo.
 */
describe("destino publico de eventos", () => {
  it("SSOT aponta para a agenda viva", () => {
    expect(AGENDA_PUBLIC_PATH).toBe("/agenda");
    expect(LAUNCH_URLS.events).toBe("/agenda");
  });

  it("item Eventos da navegacao viva nao cai em NotFound", () => {
    const items = NAV_SECTIONS.flatMap((section) => section.items);
    const events = items.find((item) => item.id === "events");
    expect(events?.href).toBe("/agenda");
    for (const item of items) {
      expect(item.href).not.toContain("/eventos");
    }
  });
});
