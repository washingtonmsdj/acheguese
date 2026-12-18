import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 26 (Empresas C, sobre a pilha 1-18 pos-A25/B25): galeria com
// identidade exata (padrao claim/catalogo) e cura de capa — galeria sem
// destaque nao segue sem capa ao receber foto, e remocao com pre-leitura
// filtrada nao trata "desconhecido" como "nao era capa".
const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  uploadMediaAsset: vi.fn(),
  queue: [] as Array<{ data: unknown; error: unknown }>,
  inserts: [] as unknown[],
  updates: [] as unknown[],
}));

vi.mock("@/integrations/supabase", () => ({ supabase: { from: mocks.from } }));
vi.mock("@/core/media/services/MediaService", () => ({
  mediaService: { uploadMediaAsset: mocks.uploadMediaAsset },
}));

import { businessGalleryService } from "../BusinessGalleryService";

function builder() {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "neq", "limit", "delete", "order"]) {
    b[m] = vi.fn(() => b);
  }
  b.insert = vi.fn((rows: unknown) => {
    mocks.inserts.push(rows);
    return b;
  });
  b.update = vi.fn((values: unknown) => {
    mocks.updates.push(values);
    return b;
  });
  b.maybeSingle = vi.fn(async () => mocks.queue.shift());
  b.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(mocks.queue.shift()).then(resolve);
  return b;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.queue.length = 0;
  mocks.inserts.length = 0;
  mocks.updates.length = 0;
  mocks.from.mockImplementation(() => builder());
  mocks.uploadMediaAsset.mockResolvedValue({ reference: "media/ref-1" });
});

const photo = (id: string, featured: boolean, order = 0) => ({
  id,
  business_id: "biz-1",
  image_url: `https://exemplo.com/${id}.jpg`,
  caption: null,
  display_order: order,
  is_featured: featured,
  created_at: "2026-01-01",
  updated_at: "2026-01-01",
});

describe("galeria onda26: identidade exata", () => {
  it("id vazio falha antes de rede em remove/setFeatured/reorder/upload", async () => {
    await expect(businessGalleryService.remove("  ", "p1")).rejects.toThrow(/empresa/i);
    await expect(businessGalleryService.setFeatured("biz-1", " ")).rejects.toThrow(/capa/i);
    await expect(businessGalleryService.reorder("biz-1", ["p1", " "])).rejects.toThrow(/reordenar/i);
    await expect(
      businessGalleryService.upload(" ", "biz-1", [new File(["x"], "a.jpg")], 0),
    ).rejects.toThrow(/perfil/i);
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.uploadMediaAsset).not.toHaveBeenCalled();
  });

  it("upload sem arquivos e no-op sem rede; contagem invalida rejeita", async () => {
    await businessGalleryService.upload("owner-1", "biz-1", [], 0);
    expect(mocks.from).not.toHaveBeenCalled();
    await expect(
      businessGalleryService.upload("owner-1", "biz-1", [new File(["x"], "a.jpg")], Number.NaN),
    ).rejects.toThrow(/invalida/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});

describe("galeria onda26: cura de capa", () => {
  it("galeria existente sem destaque: primeira foto nova vira capa, ids aparados", async () => {
    mocks.queue.push(
      { data: [photo("p1", false)], error: null }, // list existente
      { data: [{ id: "p2" }], error: null }, // insert
    );
    await businessGalleryService.upload(
      " owner-1 ",
      " biz-1 ",
      [new File(["x"], "a.jpg")],
      1,
    );
    expect(mocks.uploadMediaAsset).toHaveBeenCalledWith(
      "owner-1",
      expect.anything(),
      "business_gallery",
    );
    expect(mocks.inserts).toEqual([
      [
        expect.objectContaining({
          business_id: "biz-1",
          is_featured: true,
          display_order: 1,
        }),
      ],
    ]);
  });

  it("galeria com capa: foto nova nao rouba o destaque", async () => {
    mocks.queue.push(
      { data: [photo("p1", true)], error: null },
      { data: [{ id: "p2" }], error: null },
    );
    await businessGalleryService.upload("owner-1", "biz-1", [new File(["x"], "a.jpg")], 1);
    expect(mocks.inserts).toEqual([
      [expect.objectContaining({ is_featured: false })],
    ]);
  });

  it("remocao com pre-leitura filtrada (null) confere e promove capa", async () => {
    mocks.queue.push(
      { data: null, error: null }, // pre-leitura filtrada
      { data: [{ id: "p1" }], error: null }, // delete confirmou
      { data: [], error: null }, // nenhuma capa restante
      { data: { id: "p2" }, error: null }, // proxima foto
      { data: [], error: null }, // setFeatured: capas anteriores
      { data: [{ id: "p2" }], error: null }, // setFeatured: marcar
      { data: null, error: null }, // setFeatured: desmarcar outras
    );
    await businessGalleryService.remove("biz-1", "p1");
    expect(mocks.updates).toContainEqual({ is_featured: true });
  });
});
