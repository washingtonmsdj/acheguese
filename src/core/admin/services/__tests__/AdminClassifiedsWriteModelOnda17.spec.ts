import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 17: `AdminClassifiedsService.updateClassified` declarava
// no comentario "SSOT: Delega para ClassifiedsService.mutations" mas
// gravava os campos crus direto na tabela — removia so o `status` e
// repassava todo o resto de `Partial<AdminClassifiedData>`, um tipo
// com indice aberto (`[key: string]: unknown`). Na pratica, quem
// chamasse o metodo podia escrever QUALQUER coluna da linha:
// `seller_id` (troca silenciosa do dono do anuncio), `slug`, `id`,
// `created_at` e campos de exibicao como `seller_name` — nenhum
// deles passa pelo write-model SSOT (`toClassifiedUpdate`), que e
// quem declara os unicos campos gravaveis de um classificado
// (titulo, descricao, preco, categoria, condicao, fotos e os ids de
// local/categoria/subcategoria) e onde moram os portoes de escrita
// do modulo. A lane de vagas registrou a superficie na onda 31 dela.
//
// O contrato novo: o metodo monta o input somente com os campos do
// contrato e monta o payload pelo `toClassifiedUpdate` real — campo
// fora do contrato nunca chega ao banco, e `status` continua fora
// (mudanca de status e dos metodos especificos
// approve/reject/toggleActive, como o codigo ja declarava).
// `condition` fora de string e `photos` fora de lista sao
// descartados em vez de gravados crus: o tipo do admin os expoe
// como `unknown` pelo indice aberto, e o contrato do write-model
// exige string / string[].
//
// O fake emula o minimo do PostgREST usado pelo metodo (leitura por
// id com maybeSingle e update com single) e registra os payloads
// gravados: contra o servico antigo, os testes de contrato falham
// com o payload cru (seller_id/status-removed-only) exposto.

type Row = Record<string, unknown>;

const store = vi.hoisted(() => ({
  rows: [] as Row[],
  updatePayloads: [] as Row[],
}));

class FakeBuilder
  implements PromiseLike<{ data: Row[]; error: null }>
{
  private filters: Array<[string, unknown]> = [];
  private payload: Row | null = null;

  select() {
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push([column, value]);
    return this;
  }

  update(payload: Row) {
    this.payload = payload;
    store.updatePayloads.push(payload);
    return this;
  }

  private matches(row: Row): boolean {
    return this.filters.every(([column, value]) => row[column] === value);
  }

  async maybeSingle(): Promise<{ data: Row | null; error: null }> {
    return { data: store.rows.find((row) => this.matches(row)) ?? null, error: null };
  }

  async single(): Promise<{ data: Row | null; error: null }> {
    const row = store.rows.find((candidate) => this.matches(candidate)) ?? null;
    if (row && this.payload) Object.assign(row, this.payload);
    return { data: row, error: null };
  }

  then<TResult1 = { data: Row[]; error: null }, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: Row[]; error: null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve({
      data: store.rows.filter((row) => this.matches(row)),
      error: null,
    }).then(onfulfilled, onrejected);
  }
}

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => new FakeBuilder(),
  },
}));

vi.mock("@/shared/utils/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("@/core/profiles/services/ProfileService", () => ({
  profileService: {},
}));

import { adminClassifiedsService } from "../AdminClassifiedsService";

const TS = "2026-12-10T12:00:00.000Z";

function seedRow(): Row {
  return {
    id: "classified-1",
    seller_id: "seller-1",
    title: "Titulo antigo",
    description: "Descricao antiga",
    price: 100,
    category: "geral",
    condition: "used",
    photos: ["https://example.com/old.jpg"],
    location_id: "loc-1",
    category_id: "cat-1",
    subcategory_id: "sub-1",
    slug: "titulo-antigo",
    status: "active",
    created_at: TS,
  };
}

beforeEach(() => {
  store.rows = [seedRow()];
  store.updatePayloads = [];
});

describe("AdminClassifiedsService.updateClassified (onda 17)", () => {
  it("grava somente os campos do contrato do write-model SSOT", async () => {
    await adminClassifiedsService.updateClassified("classified-1", {
      title: "Titulo novo",
      description: "Descricao nova",
      price: 250,
      category: "veiculos",
      condition: "like_new",
      photos: ["https://example.com/new.jpg"],
      location_id: "loc-2",
      category_id: "cat-2",
      subcategory_id: "sub-2",
    });

    expect(store.updatePayloads).toHaveLength(1);
    expect(store.updatePayloads[0]).toEqual({
      title: "Titulo novo",
      description: "Descricao nova",
      price: 250,
      category: "veiculos",
      condition: "like_new",
      photos: ["https://example.com/new.jpg"],
      location_id: "loc-2",
      category_id: "cat-2",
      subcategory_id: "sub-2",
    });
  });

  it("nunca escreve seller_id, slug, id, created_at nem status pelo update generico", async () => {
    await adminClassifiedsService.updateClassified("classified-1", {
      title: "Titulo novo",
      seller_id: "outro-vendedor",
      slug: "slug-trocado",
      id: "outro-id",
      created_at: "2000-01-01T00:00:00.000Z",
      seller_name: "Nome inventado",
      status: "sold",
    });

    expect(store.updatePayloads).toHaveLength(1);
    expect(store.updatePayloads[0]).toEqual({ title: "Titulo novo" });
    expect(store.rows[0].seller_id).toBe("seller-1");
    expect(store.rows[0].slug).toBe("titulo-antigo");
    expect(store.rows[0].status).toBe("active");
  });

  it("descarta condition fora de string e photos fora de lista em vez de gravar cru", async () => {
    await adminClassifiedsService.updateClassified("classified-1", {
      title: "Titulo novo",
      condition: 123,
      photos: "nao-e-lista",
    });

    expect(store.updatePayloads).toHaveLength(1);
    expect(store.updatePayloads[0]).toEqual({ title: "Titulo novo" });
  });

  it("classificado inexistente lanca e nao escreve nada", async () => {
    await expect(
      adminClassifiedsService.updateClassified("nao-existe", { title: "X" }),
    ).rejects.toThrow("Classified not found");
    expect(store.updatePayloads).toHaveLength(0);
  });

  it("devolve a linha atualizada", async () => {
    const updated = await adminClassifiedsService.updateClassified(
      "classified-1",
      { title: "Titulo novo" },
    );

    expect(updated?.title).toBe("Titulo novo");
    expect(updated?.seller_id).toBe("seller-1");
  });

  it("fiacao: o payload nasce do toClassifiedUpdate do write-model SSOT", () => {
    const source = readFileSync(
      resolve(
        process.cwd(),
        "src/core/admin/services/AdminClassifiedsService.ts",
      ),
      "utf8",
    );
    const start = source.indexOf("async updateClassified(");
    const end = source.indexOf("async deleteClassified(", start);
    const block = source.slice(start, end);

    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(block).toContain("toClassifiedUpdate(");
    expect(block).not.toContain(".update(safeUpdates)");
    expect(source).toContain(
      'from "@/core/classifieds/services/classifieds.write-model"',
    );
  });
});
