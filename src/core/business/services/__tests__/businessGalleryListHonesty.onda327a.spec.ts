import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  payload: { data: null as unknown, error: null as unknown },
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));

vi.mock("@/core/media/services/MediaService", () => ({
  mediaService: { uploadMediaAsset: vi.fn() },
}));

import { businessGalleryService } from "../BusinessGalleryService";

const BUSINESS_DATA_ID = "11111111-1111-4111-8111-111111111111";

describe("BusinessGalleryService.list — erro não vira galeria vazia (onda 327A)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const chain: Record<string, unknown> = {};
    chain.select = vi.fn(() => chain);
    chain.eq = vi.fn(() => chain);
    chain.order = vi.fn(() => chain);
    chain.then = (resolve: (value: unknown) => void) => resolve(mocks.payload);
    mocks.from.mockReturnValue(chain);
  });

  it("payload nulo sem erro lança erro nomeado, não []", async () => {
    mocks.payload = { data: null, error: null };
    await expect(businessGalleryService.list(BUSINESS_DATA_ID)).rejects.toThrow(
      "Não foi possível carregar as fotos da empresa.",
    );
  });

  it("payload não-lista sem erro lança erro nomeado, não []", async () => {
    mocks.payload = { data: { id: "foto-1" }, error: null };
    await expect(businessGalleryService.list(BUSINESS_DATA_ID)).rejects.toThrow(
      "Não foi possível carregar as fotos da empresa.",
    );
  });

  it("id de empresa em branco recusa sem consultar, não prova galeria vazia", async () => {
    await expect(businessGalleryService.list("  ")).rejects.toThrow(
      "Não foi possível carregar as fotos da empresa.",
    );
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("[] provado segue galeria vazia e linhas provadas passam intactas", async () => {
    mocks.payload = { data: [], error: null };
    await expect(businessGalleryService.list(BUSINESS_DATA_ID)).resolves.toEqual([]);

    const photo = { id: "foto-1", business_id: BUSINESS_DATA_ID };
    mocks.payload = { data: [photo], error: null };
    await expect(businessGalleryService.list(BUSINESS_DATA_ID)).resolves.toEqual([photo]);
  });
});
