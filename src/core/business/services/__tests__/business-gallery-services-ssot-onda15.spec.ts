import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn() }));

vi.mock("@/integrations/supabase", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/core/location", () => ({
  LocationHierarchyReadService: { getDescendantIds: vi.fn() },
}));
vi.mock("@/core/location/utils", () => ({ applyTerritoryFilter: vi.fn() }));
vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: { getProfilesByIds: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/core/contact", () => ({ EntityContactService: {} }));
vi.mock("@/shared/utils/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/core/business/services/BusinessService", () => ({
  BusinessService: { getGallery: vi.fn(), getServices: vi.fn() },
}));

import { businessCatalogService } from "../businessCatalogService";
import {
  listBusinessGalleryPhotos,
  toPublicGalleryImageUrls,
  type BusinessGalleryPhoto,
} from "../businessGallery.read";
import { getGallery, getServices } from "../business.queries";
import { toPublicService } from "@/modules/business/hooks/useBusinessServices";

const PROFILE_ID = "00000000-0000-4000-8000-000000000001";
const DATA_ID = "00000000-0000-4000-8000-000000000002";

function createQuery(result: { data: unknown; error: Error | null }) {
  const query = {
    select: vi.fn(),
    in: vi.fn(),
    eq: vi.fn(),
    neq: vi.fn(),
    ilike: vi.fn(),
    order: vi.fn(),
    range: vi.fn(),
    limit: vi.fn(),
    maybeSingle: vi.fn(),
    then: (
      resolve: (value: typeof result) => unknown,
      reject?: (error: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject),
  };
  for (const method of [
    query.select,
    query.in,
    query.eq,
    query.neq,
    query.ilike,
    query.order,
    query.range,
    query.limit,
  ]) {
    method.mockReturnValue(query);
  }
  query.maybeSingle.mockResolvedValue(result);
  return query;
}

function photo(
  overrides: Partial<BusinessGalleryPhoto>,
): BusinessGalleryPhoto {
  return {
    id: "photo",
    business_id: DATA_ID,
    image_url: "https://example.test/photo.jpg",
    caption: null,
    display_order: 0,
    is_featured: false,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

beforeEach(() => {
  mocks.from.mockReset();
});

describe("fonte tipada unica galeria/servicos (onda 15)", () => {
  it("listServices traduz is_active/duration, ordena por nome e escopa no profile_id", async () => {
    const services = createQuery({
      data: [
        {
          id: "s1",
          business_id: PROFILE_ID,
          name: "Aula",
          description: null,
          price: 0,
          duration: 60,
          is_active: false,
          created_at: "2026-01-01",
        },
      ],
      error: null,
    });
    mocks.from.mockReturnValueOnce(services);

    const result = await businessCatalogService.listServices(PROFILE_ID);

    expect(mocks.from).toHaveBeenCalledWith("business_services");
    expect(services.eq).toHaveBeenCalledWith("business_id", PROFILE_ID);
    expect(services.order).toHaveBeenCalledWith("name", {
      ascending: true,
    });
    expect(result).toEqual([
      expect.objectContaining({
        id: "s1",
        kind: "service",
        price: 0,
        active: false,
        duration: 60,
      }),
    ]);
    // Projecao publica nao descarta o servico (bug do mapper anterior).
    expect(toPublicService(result[0], PROFILE_ID)).toMatchObject({
      id: "s1",
      business_id: PROFILE_ID,
      active: false,
      duration: "60",
      price: 0,
    });
  });

  it("getServices delega a fonte tipada e propaga erro (erro != vazio)", async () => {
    const outage = new Error("services unavailable");
    mocks.from.mockReturnValueOnce(
      createQuery({ data: null, error: outage }),
    );
    await expect(getServices(PROFILE_ID)).rejects.toBe(outage);

    mocks.from.mockReturnValueOnce(createQuery({ data: [], error: null }));
    await expect(getServices(PROFILE_ID)).resolves.toEqual([]);
  });

  it("leitura da galeria escopa em business_data.id e propaga erro", async () => {
    const gallery = createQuery({
      data: [photo({ id: "p1" })],
      error: null,
    });
    mocks.from.mockReturnValueOnce(gallery);
    await expect(listBusinessGalleryPhotos(DATA_ID)).resolves.toHaveLength(1);
    expect(mocks.from).toHaveBeenCalledWith("business_gallery");
    expect(gallery.eq).toHaveBeenCalledWith("business_id", DATA_ID);

    const outage = new Error("gallery unavailable");
    mocks.from.mockReturnValueOnce(
      createQuery({ data: null, error: outage }),
    );
    await expect(listBusinessGalleryPhotos(DATA_ID)).rejects.toBe(outage);
  });

  it("projecao publica poe destaque primeiro e descarta URL vazia", () => {
    const urls = toPublicGalleryImageUrls([
      photo({ id: "a", image_url: "a.jpg", display_order: 0 }),
      photo({
        id: "b",
        image_url: "b.jpg",
        display_order: 5,
        is_featured: true,
      }),
      photo({ id: "c", image_url: "", display_order: 1 }),
      photo({ id: "d", image_url: "d.jpg", display_order: 2 }),
    ]);
    expect(urls).toEqual(["b.jpg", "a.jpg", "d.jpg"]);
  });

  it("getGallery resolve profile_id -> business_data.id e usa a mesma fonte", async () => {
    mocks.from
      .mockReturnValueOnce(createQuery({ data: [], error: null }))
      .mockReturnValueOnce(
        createQuery({ data: [{ id: DATA_ID }], error: null }),
      )
      .mockReturnValueOnce(
        createQuery({
          data: [
            photo({ id: "x", image_url: "x.jpg", display_order: 1 }),
            photo({
              id: "y",
              image_url: "y.jpg",
              display_order: 9,
              is_featured: true,
            }),
          ],
          error: null,
        }),
      );

    await expect(getGallery(PROFILE_ID)).resolves.toEqual(["y.jpg", "x.jpg"]);
    expect(mocks.from).toHaveBeenNthCalledWith(1, "business_gallery");
    expect(mocks.from).toHaveBeenNthCalledWith(2, "business_data");
    expect(mocks.from).toHaveBeenNthCalledWith(3, "business_gallery");
  });
});
