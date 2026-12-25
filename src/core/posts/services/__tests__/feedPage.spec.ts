import { describe, expect, it } from "vitest";

import { resolveFeedPage } from "../feedPage";

interface Row {
  id: string;
  created_at: string;
  content: string;
}

const row = (id: string, content = `post ${id}`): Row => ({
  id,
  created_at: `2026-12-18T10:00:${id.padStart(2, "0")}.000Z`,
  content,
});

// Seed com espaço à esquerda escapa do `ilike '[SEED%'` do SQL e só é
// removido no cliente — é ele que ocupava vaga da janela limit+1.
const seed = (id: string): Row => row(id, `  [SEED] fixture ${id}`);

describe("resolveFeedPage (onda 338B)", () => {
  it("seed na janela não mata o hasMore: página curta continua paginável", () => {
    // limit=2, janela crua de 3: 1 visível + 2 seed. Antes: rows=1,
    // hasMore=false e posts reais além da janela ficavam inalcançáveis.
    const page = resolveFeedPage([row("3"), seed("2"), seed("1")], 2);

    expect(page.posts.map((post) => post.id)).toEqual(["3"]);
    expect(page.hasMore).toBe(true);
    // Cursor avança além de toda a janela crua (nada visível foi pulado).
    expect(page.nextCursorRow?.id).toBe("1");
  });

  it("janela só de seed devolve página vazia paginável, não fim do feed", () => {
    const page = resolveFeedPage([seed("3"), seed("2"), seed("1")], 2);

    expect(page.posts).toEqual([]);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursorRow?.id).toBe("1");
  });

  it("excedente visível: corta no limit e o cursor fica no último entregue", () => {
    const page = resolveFeedPage([row("3"), row("2"), row("1")], 2);

    expect(page.posts.map((post) => post.id)).toEqual(["3", "2"]);
    expect(page.hasMore).toBe(true);
    // O post "1" NÃO é pulado: ele volta na próxima página.
    expect(page.nextCursorRow?.id).toBe("2");
  });

  it("seed no excedente não pula o visível entregue nem inventa página", () => {
    const page = resolveFeedPage([row("3"), row("2"), seed("1")], 2);

    expect(page.posts.map((post) => post.id)).toEqual(["3", "2"]);
    expect(page.hasMore).toBe(true);
    expect(page.nextCursorRow?.id).toBe("1");
  });

  it("janela crua dentro do limit é fim de verdade, mesmo com seed", () => {
    const page = resolveFeedPage([row("2"), seed("1")], 2);

    expect(page.posts.map((post) => post.id)).toEqual(["2"]);
    expect(page.hasMore).toBe(false);
    expect(page.nextCursorRow).toBeNull();
  });

  it("feed vazio continua vazio sem cursor", () => {
    const page = resolveFeedPage([], 20);

    expect(page.posts).toEqual([]);
    expect(page.hasMore).toBe(false);
    expect(page.nextCursorRow).toBeNull();
  });
});
