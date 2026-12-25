import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: { data: null as unknown, error: null as unknown },
  singleResult: { data: null as unknown, error: null as unknown },
  inserted: null as Record<string, unknown> | null,
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const builder: Record<string, unknown> = {};
      builder.select = () => builder;
      builder.eq = () => builder;
      builder.order = () => builder;
      builder.update = () => builder;
      builder.delete = () => builder;
      builder.insert = (values: Record<string, unknown>) => {
        state.inserted = values;
        return builder;
      };
      builder.single = () => Promise.resolve(state.singleResult);
      builder.then = (resolve: (v: unknown) => void) =>
        resolve(state.result);
      return builder;
    },
  },
}));

vi.mock("@/core/media/services/MediaService", () => ({
  mediaService: { uploadMediaAsset: vi.fn() },
}));

import { BannerService } from "../BannerService";

describe("BannerService onda283", () => {
  beforeEach(() => {
    state.result = { data: [], error: null };
    state.singleResult = { data: null, error: null };
    state.inserted = null;
  });

  it("getAllBanners lanca em erro (erro != lista vazia)", async () => {
    state.result = { data: null, error: { message: "rls negou" } };
    await expect(BannerService.getAllBanners()).rejects.toThrow(/rls negou/);
  });

  it("getActiveBanners lanca em erro em vez de engolir", async () => {
    state.result = { data: null, error: { message: "schema cache" } };
    await expect(BannerService.getActiveBanners("top")).rejects.toThrow(
      /schema cache/,
    );
  });

  it("createBanner respeita is_active=false e nao envia campo fora do schema", async () => {
    state.singleResult = {
      data: { id: "b1", is_active: false },
      error: null,
    };
    await BannerService.createBanner({
      title: "Promo",
      image_url: "https://x/y.png",
      position: "top",
      is_active: false,
    });
    expect(state.inserted).toMatchObject({ is_active: false, priority: 0 });
    expect(state.inserted).not.toHaveProperty("description");
    expect(state.inserted).not.toHaveProperty("page");
    expect(state.inserted).not.toHaveProperty("background_color");
  });

  it("createBanner sem is_active assume ativo", async () => {
    state.singleResult = { data: { id: "b2", is_active: true }, error: null };
    await BannerService.createBanner({
      title: "Promo",
      image_url: "https://x/y.png",
      position: "middle",
      priority: 3,
    });
    expect(state.inserted).toMatchObject({ is_active: true, priority: 3 });
  });
});
