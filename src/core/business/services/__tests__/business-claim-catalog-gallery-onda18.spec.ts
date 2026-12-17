import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 18: parte do contrato broker claim->catalogo->galeria (onda 16) que
// cabe sem backend novo — nada de perda silenciosa nos writers diretos que
// restam ate o broker pos-#660.
const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  getCurrentUser: vi.fn(),
  uploadMediaAsset: vi.fn(),
  queue: [] as Array<{ data: unknown; error: unknown }>,
  inserts: [] as unknown[],
  updates: [] as unknown[],
}));

vi.mock("@/integrations/supabase", () => ({ supabase: { from: mocks.from } }));
vi.mock("@/core/session/services/SessionService", () => ({
  SessionService: { getCurrentUser: mocks.getCurrentUser },
}));
vi.mock("@/shared/utils/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock("@/core/media/services/MediaService", () => ({
  mediaService: { uploadMediaAsset: mocks.uploadMediaAsset },
}));

import { BusinessClaimService } from "../BusinessClaimService";
import { businessGalleryService } from "../BusinessGalleryService";
import { businessCatalogService } from "../businessCatalogService";

function builder() {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "neq", "order", "limit", "delete"]) {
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
  b.single = vi.fn(async () => mocks.queue.shift());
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
  mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
});

describe("claim: limite rejeita, nao trunca", () => {
  it("mensagem >1000 falha antes de sessao e de qualquer escrita", async () => {
    await expect(
      BusinessClaimService.requestClaim({
        businessId: "biz-1",
        message: "x".repeat(1001),
      }),
    ).rejects.toThrow(/1000/);
    expect(mocks.getCurrentUser).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("businessId vazio falha alto", async () => {
    await expect(
      BusinessClaimService.requestClaim({ businessId: "  " }),
    ).rejects.toThrow(/Informe a empresa/);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("mensagem de exatamente 1000 e gravada inteira", async () => {
    mocks.queue.push(
      { data: null, error: null }, // sem claim pendente
      { data: { id: "claim-1", status: "pendente" }, error: null },
    );
    const message = "y".repeat(1000);
    await expect(
      BusinessClaimService.requestClaim({ businessId: "biz-1", message }),
    ).resolves.toMatchObject({ id: "claim-1", created: true });
    expect(mocks.inserts[0]).toMatchObject({ mensagem: message });
  });
});

describe("catalogo: sem campo descartado, retorno com id", () => {
  const service = {
    kind: "service" as const,
    name: "Aula",
    description: "",
    price: null,
    active: true,
    category: "",
    image: null,
  };

  it("servico com categoria ou foto e rejeitado antes de escrever", async () => {
    await expect(
      businessCatalogService.save("owner", { ...service, category: "Arte" }),
    ).rejects.toThrow(/não aceita categoria/);
    await expect(
      businessCatalogService.save("owner", { ...service, image: "foto-1" }),
    ).rejects.toThrow(/não aceita categoria/);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("save devolve {id, kind} (contrato saveCatalogItem)", async () => {
    mocks.queue.push({ data: { id: "svc-1" }, error: null });
    await expect(businessCatalogService.save("owner", service)).resolves.toEqual({
      id: "svc-1",
      kind: "service",
    });
  });
});

describe("galeria: insert tudo-ou-nada e reorder permutacao exata", () => {
  const photo = (id: string, order: number) => ({
    id,
    business_id: "biz-1",
    image_url: id,
    caption: null,
    display_order: order,
    is_featured: order === 0,
    created_at: "2026-01-01",
    updated_at: "2026-01-01",
  });

  it("upload grava todas as linhas num insert unico", async () => {
    mocks.queue.push(
      { data: [], error: null }, // list: galeria vazia
      { data: [{ id: "a" }, { id: "b" }], error: null }, // insert unico
    );
    mocks.uploadMediaAsset
      .mockResolvedValueOnce({ reference: "ref-a" })
      .mockResolvedValueOnce({ reference: "ref-b" });
    const files = [
      new File(["a"], "a.jpg", { type: "image/jpeg" }),
      new File(["b"], "b.jpg", { type: "image/jpeg" }),
    ];
    await businessGalleryService.upload("owner", "biz-1", files, 0);
    expect(mocks.inserts).toHaveLength(1);
    expect(mocks.inserts[0]).toEqual([
      expect.objectContaining({ image_url: "ref-a", display_order: 0, is_featured: true }),
      expect.objectContaining({ image_url: "ref-b", display_order: 1, is_featured: false }),
    ]);
  });

  it("falha de upload nao grava linha alguma", async () => {
    mocks.queue.push({ data: [], error: null });
    mocks.uploadMediaAsset
      .mockResolvedValueOnce({ reference: "ref-a" })
      .mockRejectedValueOnce(new Error("upload falhou"));
    const files = [
      new File(["a"], "a.jpg", { type: "image/jpeg" }),
      new File(["b"], "b.jpg", { type: "image/jpeg" }),
    ];
    await expect(
      businessGalleryService.upload("owner", "biz-1", files, 0),
    ).rejects.toThrow("upload falhou");
    expect(mocks.inserts).toHaveLength(0);
  });

  it("reorder que nao e permutacao exata nao escreve nada", async () => {
    mocks.queue.push({ data: [photo("p1", 0), photo("p2", 1)], error: null });
    await expect(
      businessGalleryService.reorder("biz-1", ["p2", "p2"]),
    ).rejects.toThrow(/recarregue/);
    expect(mocks.updates).toHaveLength(0);
  });

  it("reorder valido normaliza display_order sequencial", async () => {
    mocks.queue.push(
      { data: [photo("p1", 0), photo("p2", 1)], error: null },
      { data: [{ id: "p2" }], error: null },
      { data: [{ id: "p1" }], error: null },
    );
    await businessGalleryService.reorder("biz-1", ["p2", "p1"]);
    expect(mocks.updates).toEqual([{ display_order: 0 }, { display_order: 1 }]);
  });
});
