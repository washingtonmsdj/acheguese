import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  update: vi.fn(),
  featureBusinessEq: vi.fn(),
  featurePhotoEq: vi.fn(),
  featureSelect: vi.fn(),
  siblingBusinessEq: vi.fn(),
  siblingPhotoNeq: vi.fn(),
  readSelect: vi.fn(),
  readBusinessEq: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: mocks.from,
  },
}));

vi.mock("@/core/media/services/MediaService", () => ({
  mediaService: {
    uploadMediaAsset: vi.fn(),
  },
}));

import { businessGalleryService } from "../BusinessGalleryService";

const BUSINESS_DATA_ID = "11111111-1111-4111-8111-111111111111";
const PHOTO_ID = "22222222-2222-4222-8222-222222222222";

describe("BusinessGalleryService", () => {
  beforeEach(() => {
    vi.clearAllMocks();

<<<<<<< ours
    // Onda 19: setFeatured le a capa atual antes de escrever (compensacao).
    const priorEq = vi.fn().mockResolvedValue({ data: [], error: null });
    const priorSelect = vi.fn(() => ({ eq: vi.fn(() => ({ eq: priorEq })) }));
    mocks.from.mockReturnValue({ update: mocks.update, select: priorSelect });
=======
    // Onda 284A: setFeatured le o estado anterior, desmarca as outras
    // e so entao destaca o alvo (falha no meio nao deixa duas capas).
    mocks.from
      .mockReturnValueOnce({ select: mocks.readSelect })
      .mockReturnValue({ update: mocks.update });
    mocks.readSelect.mockReturnValue({ eq: mocks.readBusinessEq });
    mocks.readBusinessEq.mockResolvedValue({
      data: [{ id: PHOTO_ID, is_featured: false }],
      error: null,
    });
>>>>>>> theirs
    mocks.update
      .mockReturnValueOnce({ eq: mocks.siblingBusinessEq })
      .mockReturnValueOnce({ eq: mocks.featureBusinessEq });

    mocks.featureBusinessEq.mockReturnValue({ eq: mocks.featurePhotoEq });
    // O servico confirma a linha afetada com .select("id") apos os filtros
    // (padrao onda 12): o mock precisa modelar essa etapa da cadeia.
    mocks.featurePhotoEq.mockReturnValue({ select: mocks.featureSelect });
    mocks.featureSelect.mockResolvedValue({
      data: [{ id: PHOTO_ID }],
      error: null,
    });

    mocks.siblingBusinessEq.mockReturnValue({ neq: mocks.siblingPhotoNeq });
    mocks.siblingPhotoNeq.mockResolvedValue({ error: null });
  });

  it("scopes both cover updates to the same business gallery", async () => {
    await businessGalleryService.setFeatured(BUSINESS_DATA_ID, PHOTO_ID);

    expect(mocks.from).toHaveBeenNthCalledWith(1, "business_gallery");
    expect(mocks.from).toHaveBeenNthCalledWith(2, "business_gallery");
    expect(mocks.from).toHaveBeenNthCalledWith(3, "business_gallery");
<<<<<<< ours

    expect(mocks.update).toHaveBeenNthCalledWith(1, { is_featured: true });
    expect(mocks.featureBusinessEq).toHaveBeenCalledWith(
=======
    expect(mocks.readSelect).toHaveBeenCalledWith("id,is_featured");
    expect(mocks.readBusinessEq).toHaveBeenCalledWith(
>>>>>>> theirs
      "business_id",
      BUSINESS_DATA_ID,
    );

    expect(mocks.update).toHaveBeenNthCalledWith(1, { is_featured: false });
    expect(mocks.siblingBusinessEq).toHaveBeenCalledWith(
      "business_id",
      BUSINESS_DATA_ID,
    );
    expect(mocks.siblingPhotoNeq).toHaveBeenCalledWith("id", PHOTO_ID);

    expect(mocks.update).toHaveBeenNthCalledWith(2, { is_featured: true });
    expect(mocks.featureBusinessEq).toHaveBeenCalledWith(
      "business_id",
      BUSINESS_DATA_ID,
    );
    expect(mocks.featurePhotoEq).toHaveBeenCalledWith("id", PHOTO_ID);
    expect(mocks.featureSelect).toHaveBeenCalledWith("id");
  });
});
