import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  appendClassifiedPhotoItems,
  applyClassifiedPhotoPreview,
  moveClassifiedPhotoItem,
  removeClassifiedPhotoItem,
} from "../classifiedPhotoItems";

// Onda 302B — previews da criação desalinhavam dos arquivos:
// `photos` na ordem de seleção, `photoPreviews` na ordem de
// conclusão do FileReader. Capa exibida != primeira foto enviada;
// remover/mover pelo preview agia sobre outro arquivo; remover
// durante a leitura deixava preview órfão.
describe("fotos da criação de classificado (onda 302B)", () => {
  const file = (name: string) => new File(["x"], name, { type: "image/jpeg" });
  let seq = 0;
  const createId = () => `foto-${++seq}`;

  it("preview concluído fora de ordem fica com o próprio arquivo, sem mudar posição", () => {
    const { items, added } = appendClassifiedPhotoItems(
      [],
      [file("capa.jpg"), file("lado.jpg")],
      createId,
    );
    // A segunda (menor) termina de ler primeiro.
    let next = applyClassifiedPhotoPreview(items, added[1].id, "data:lado");
    next = applyClassifiedPhotoPreview(next, added[0].id, "data:capa");

    expect(next.map((item) => item.file.name)).toEqual(["capa.jpg", "lado.jpg"]);
    expect(next.map((item) => item.preview)).toEqual(["data:capa", "data:lado"]);
  });

  it("remover durante a leitura descarta o preview tardio (sem órfão nem ressurreição)", () => {
    const { items, added } = appendClassifiedPhotoItems(
      [],
      [file("a.jpg"), file("b.jpg")],
      createId,
    );
    const withoutFirst = removeClassifiedPhotoItem(items, 0);
    const next = applyClassifiedPhotoPreview(
      withoutFirst,
      added[0].id,
      "data:a",
    );

    expect(next).toHaveLength(1);
    expect(next[0].file.name).toBe("b.jpg");
    expect(next[0].preview).toBeNull();
  });

  it("mover leva arquivo e preview juntos (capa é quem sobe)", () => {
    const { items, added } = appendClassifiedPhotoItems(
      [],
      [file("a.jpg"), file("b.jpg")],
      createId,
    );
    let next = applyClassifiedPhotoPreview(items, added[0].id, "data:a");
    next = applyClassifiedPhotoPreview(next, added[1].id, "data:b");
    next = moveClassifiedPhotoItem(next, 1, 0);

    expect(next.map((item) => [item.file.name, item.preview])).toEqual([
      ["b.jpg", "data:b"],
      ["a.jpg", "data:a"],
    ]);
    // Fora do intervalo: nada muda.
    expect(moveClassifiedPhotoItem(next, 0, 5)).toEqual(next);
  });

  it("página mantém uma lista só (sem photoPreviews paralelo) e a etapa recebe os itens", () => {
    const page = readFileSync(
      "src/modules/classifieds/pages/NovoClassificadoPage.tsx",
      "utf8",
    );
    expect(page).not.toContain("setPhotoPreviews");
    expect(page).toContain("applyClassifiedPhotoPreview");
    expect(page).toContain("photoItems={photoItems}");

    const sections = readFileSync(
      "src/modules/classifieds/pages/NovoClassificadoPageSections.tsx",
      "utf8",
    );
    expect(sections).toContain("photoItems.map((item, index)");
    expect(sections).not.toContain("photoPreviews.map");
  });
});
