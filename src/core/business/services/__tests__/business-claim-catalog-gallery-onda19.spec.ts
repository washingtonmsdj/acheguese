import { beforeEach, describe, expect, it, vi } from "vitest";

// Onda 19: perdas silenciosas restantes nos writers diretos claim/
// catalogo/galeria (broker completo segue pos-#660, contrato onda 16).
// Catalogo nao trunca em 1000, identidade/kind exatos, evidencia sem
// credencial embutida nem duplicata normalizada, galeria com ordem
// deterministica, compensacao de capa e verdade sobre sucesso parcial.
const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  getCurrentUser: vi.fn(),
  uploadMediaAsset: vi.fn(),
  queue: [] as Array<{ data: unknown; error: unknown }>,
  inserts: [] as unknown[],
  updates: [] as unknown[],
  orders: [] as unknown[],
  ranges: [] as unknown[],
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
import {
  businessCatalogService,
  type BusinessCatalogItem,
  type CatalogInput,
} from "../businessCatalogService";

function builder() {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "neq", "limit", "delete"]) {
    b[m] = vi.fn(() => b);
  }
  b.order = vi.fn((column: unknown, options: unknown) => {
    mocks.orders.push([column, options]);
    return b;
  });
  b.range = vi.fn((from: unknown, to: unknown) => {
    mocks.ranges.push([from, to]);
    return b;
  });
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
  mocks.orders.length = 0;
  mocks.ranges.length = 0;
  mocks.from.mockImplementation(() => builder());
  mocks.getCurrentUser.mockResolvedValue({ id: "user-1" });
});

const productRow = (index: number) => ({
  id: `p-${index}`,
  nome: `Produto ${index}`,
  descricao: null,
  preco: null,
  ativo: true,
  categoria: null,
  imagem: null,
  created_at: "2026-01-01",
});

describe("catalogo: leitura exaustiva, sem truncamento silencioso", () => {
  it("pagina produtos alem de 1000 e devolve todos", async () => {
    mocks.queue.push(
      { data: Array.from({ length: 1000 }, (_, i) => productRow(i)), error: null },
      { data: [], error: null }, // servicos
      { data: [productRow(1000)], error: null }, // produtos pagina 2
    );
    const result = await businessCatalogService.list("owner");
    expect(result).toHaveLength(1001);
    expect(result[1000].id).toBe("p-1000");
    expect(mocks.ranges).toContainEqual([1000, 1999]);
  });

  it("erro na pagina 2 rejeita, nao devolve catalogo parcial", async () => {
    mocks.queue.push(
      { data: Array.from({ length: 1000 }, (_, i) => productRow(i)), error: null },
      { data: [], error: null },
      { data: null, error: new Error("pagina 2 falhou") },
    );
    await expect(businessCatalogService.list("owner")).rejects.toThrow(
      "pagina 2 falhou",
    );
  });
});

describe("catalogo: identidade e kind exatos", () => {
  const service: CatalogInput = {
    kind: "service",
    name: "Aula",
    description: "",
    price: null,
    active: true,
    category: "",
    image: null,
  };

  it("kind fora do vocabulario nao vira servico em silencio", async () => {
    await expect(
      businessCatalogService.save("owner", {
        ...service,
        kind: "produto" as CatalogInput["kind"],
      }),
    ).rejects.toThrow(/tipo de item/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("businessId vazio falha antes de escrever; espacos sao aparados", async () => {
    await expect(businessCatalogService.save("  ", service)).rejects.toThrow(
      /empresa/i,
    );
    expect(mocks.from).not.toHaveBeenCalled();

    mocks.queue.push({ data: { id: "svc-1" }, error: null });
    await businessCatalogService.save(" owner ", service);
    expect(mocks.inserts[0]).toMatchObject({ business_id: "owner" });
  });

  it("imagem so com espacos vira null; imagem real e aparada", async () => {
    const product: CatalogInput = { ...service, kind: "product" };
    mocks.queue.push(
      { data: { id: "p-1" }, error: null },
      { data: { id: "p-2" }, error: null },
    );
    await businessCatalogService.save("owner", { ...product, image: "   " });
    await businessCatalogService.save("owner", {
      ...product,
      image: "  foto-1  ",
    });
    expect(mocks.inserts[0]).toMatchObject({ imagem: null });
    expect(mocks.inserts[1]).toMatchObject({ imagem: "foto-1" });
  });

  // Fusao onda 20: remove() do item19 original usava ownerProfileId sem
  // definir (ReferenceError em runtime, erro de typecheck) e kind fora do
  // vocabulario caia no ramo servico. Identidade aparada + kind exato.
  it("remove apara identidade e rejeita kind fora do vocabulario", async () => {
    const item: BusinessCatalogItem = {
      id: "p-1",
      kind: "product",
      name: "Livro",
      description: "",
      price: null,
      active: true,
      category: "",
      image: null,
      duration: null,
      promotionalPrice: null,
      stock: null,
      featured: false,
      promotion: false,
      createdAt: "2026-01-01",
    };
    mocks.queue.push({ data: { id: "p-1" }, error: null });
    await businessCatalogService.remove(" owner ", item);
    expect(mocks.from).toHaveBeenCalledWith("business_products");
    await expect(
      businessCatalogService.remove("owner", {
        ...item,
        kind: "produto" as BusinessCatalogItem["kind"],
      }),
    ).rejects.toThrow(/tipo de item/i);
    await expect(businessCatalogService.remove("  ", item)).rejects.toThrow(
      /empresa/i,
    );
  });
});

describe("claim: identidade aparada e evidencia limpa", () => {
  it("businessId com espacos grava a identidade aparada", async () => {
    mocks.queue.push(
      { data: null, error: null },
      { data: { id: "claim-1", status: "pendente" }, error: null },
    );
    await BusinessClaimService.requestClaim({ businessId: " biz-1 " });
    expect(mocks.inserts[0]).toMatchObject({ business_id: "biz-1" });
  });

  it("URL de evidencia com credencial embutida e rejeitada antes da sessao", async () => {
    await expect(
      BusinessClaimService.requestClaim({
        businessId: "biz-1",
        officialEvidenceUrls: ["https://usuario:segredo@example.com/perfil"],
      }),
    ).rejects.toThrow(/credencial/i);
    expect(mocks.getCurrentUser).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("duplicatas equivalentes apos normalizacao contam uma vez", async () => {
    mocks.queue.push(
      { data: null, error: null },
      { data: { id: "claim-1", status: "pendente" }, error: null },
    );
    await BusinessClaimService.requestClaim({
      businessId: "biz-1",
      officialEvidenceUrls: [
        "https://example.com",
        "https://example.com/",
        "https://example.com/a",
        "https://example.com/b",
        "https://example.com/c",
        "https://example.com/d",
      ],
    });
    const inserted = mocks.inserts[0] as { documents: unknown[] };
    expect(inserted.documents).toHaveLength(5);
  });
});

describe("galeria: ordem deterministica e verdade parcial", () => {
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

  it("list desempata por id (mesma ordem da promocao)", async () => {
    mocks.queue.push({ data: [], error: null });
    await businessGalleryService.list("biz-1");
    expect(mocks.orders).toEqual([
      ["display_order", { ascending: true }],
      ["created_at", { ascending: true }],
      ["id", { ascending: true }],
    ]);
  });

  it("setFeatured compensa se desmarcar as outras falhar", async () => {
    mocks.queue.push(
      { data: [{ id: "old" }], error: null }, // capa atual
      { data: [{ id: "new" }], error: null }, // marca nova
      { data: null, error: new Error("desmarcar falhou") },
      { data: null, error: null }, // rollback: desmarca nova
      { data: null, error: null }, // rollback: remarca antiga
    );
    await expect(
      businessGalleryService.setFeatured("biz-1", "new"),
    ).rejects.toThrow("desmarcar falhou");
    expect(mocks.updates).toEqual([
      { is_featured: true },
      { is_featured: false },
      { is_featured: false },
      { is_featured: true },
    ]);
  });

  it("remover capa com promocao falha diz que removeu", async () => {
    mocks.queue.push(
      { data: { is_featured: true }, error: null }, // leitura
      { data: [{ id: "p1" }], error: null }, // delete
      { data: { id: "p2" }, error: null }, // proxima
      { data: [], error: null }, // capas atuais (nenhuma)
      { data: null, error: new Error("promover falhou") }, // marca p2
    );
    await expect(businessGalleryService.remove("biz-1", "p1")).rejects.toThrow(
      /removida.*capa/i,
    );
  });

  it("reorder com falha no meio diz que aplicou parcialmente", async () => {
    mocks.queue.push(
      { data: [photo("p1", 0), photo("p2", 1)], error: null },
      { data: [{ id: "p2" }], error: null },
      { data: null, error: new Error("update falhou") },
    );
    await expect(
      businessGalleryService.reorder("biz-1", ["p2", "p1"]),
    ).rejects.toThrow(/parcialmente.*recarregue/i);
    expect(mocks.updates).toHaveLength(2);
  });
});
