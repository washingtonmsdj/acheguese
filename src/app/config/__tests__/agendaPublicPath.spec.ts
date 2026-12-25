import { describe, expect, it } from "vitest";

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

});
