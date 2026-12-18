import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 284A — mutações multi-passo da galeria da Central não podem
 * reportar "nada aconteceu" quando parte já foi aplicada:
 * upload em lote parcial, capa duplicada/sem capa e reordenação
 * parcial. O fake abaixo modela a tabela em memória para provar o
 * estado final, não só as chamadas.
 */

type Row = {
  id: string;
  business_id: string;
  image_url: string;
  caption: string | null;
  display_order: number;
  is_featured: boolean;
  created_at: string;
  updated_at: string;
};

type FailureRule = {
  match: (query: {
    op: string;
    patch: Record<string, unknown> | null;
    filters: Array<{ kind: string; column: string; value: unknown }>;
  }) => boolean;
  message: string;
  remaining: number;
};

const state = vi.hoisted(() => ({
  rows: [] as Row[],
  failures: [] as FailureRule[],
  insertSeq: 0,
  uploadMediaAsset: vi.fn(),
}));

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: () => {
      const query = {
        op: "select" as string,
        patch: null as Record<string, unknown> | null,
        insertRow: null as Record<string, unknown> | null,
        returning: false,
        filters: [] as Array<{ kind: string; column: string; value: unknown }>,
        orderBy: [] as string[],
        limitN: null as number | null,
        mode: "many" as string,
        select() {
          if (query.op !== "select") query.returning = true;
          return query;
        },
        insert(row: Record<string, unknown>) {
          query.op = "insert";
          query.insertRow = row;
          return query;
        },
        update(patch: Record<string, unknown>) {
          query.op = "update";
          query.patch = patch;
          return query;
        },
        delete() {
          query.op = "delete";
          return query;
        },
        eq(column: string, value: unknown) {
          query.filters.push({ kind: "eq", column, value });
          return query;
        },
        neq(column: string, value: unknown) {
          query.filters.push({ kind: "neq", column, value });
          return query;
        },
        in(column: string, value: unknown) {
          query.filters.push({ kind: "in", column, value });
          return query;
        },
        order(column: string) {
          query.orderBy.push(column);
          return query;
        },
        limit(n: number) {
          query.limitN = n;
          return query;
        },
        maybeSingle() {
          query.mode = "maybeSingle";
          return execute();
        },
        single() {
          query.mode = "single";
          return execute();
        },
        then(
          resolve: (value: unknown) => unknown,
          reject?: (reason: unknown) => unknown,
        ) {
          return execute().then(resolve, reject);
        },
      };

      function matches(row: Row): boolean {
        return query.filters.every((filter) => {
          const cell = (row as unknown as Record<string, unknown>)[filter.column];
          if (filter.kind === "eq") return cell === filter.value;
          if (filter.kind === "neq") return cell !== filter.value;
          return (filter.value as unknown[]).includes(cell);
        });
      }

      async function execute(): Promise<{ data: unknown; error: unknown }> {
        const rule = state.failures.find(
          (failure) => failure.remaining > 0 && failure.match(query),
        );
        if (rule) {
          rule.remaining -= 1;
          return { data: null, error: { message: rule.message } };
        }
        if (query.op === "insert") {
          state.insertSeq += 1;
          const row = {
            id: `nova-${state.insertSeq}`,
            caption: null,
            created_at: `2026-12-18T00:00:0${state.insertSeq}Z`,
            updated_at: `2026-12-18T00:00:0${state.insertSeq}Z`,
            ...query.insertRow,
          } as Row;
          state.rows.push(row);
          return {
            data: query.mode === "single" ? row : [row],
            error: null,
          };
        }
        const selected = state.rows.filter(matches);
        if (query.op === "update") {
          selected.forEach((row) => Object.assign(row, query.patch));
          return {
            data: query.returning ? selected.map((row) => ({ id: row.id })) : null,
            error: null,
          };
        }
        if (query.op === "delete") {
          state.rows = state.rows.filter((row) => !matches(row));
          return {
            data: query.returning ? selected.map((row) => ({ id: row.id })) : null,
            error: null,
          };
        }
        const sorted = [...selected].sort((a, b) => {
          for (const column of query.orderBy) {
            const av = (a as unknown as Record<string, unknown>)[column];
            const bv = (b as unknown as Record<string, unknown>)[column];
            if (av !== bv) return (av as number) < (bv as number) ? -1 : 1;
          }
          return 0;
        });
        const limited =
          query.limitN === null ? sorted : sorted.slice(0, query.limitN);
        if (query.mode === "maybeSingle") {
          return { data: limited[0] ?? null, error: null };
        }
        if (query.mode === "single") {
          return limited[0]
            ? { data: limited[0], error: null }
            : { data: null, error: { message: "no rows", code: "PGRST116" } };
        }
        return { data: limited, error: null };
      }

      return query;
    },
  },
}));

vi.mock("@/core/media/services/MediaService", () => ({
  mediaService: { uploadMediaAsset: state.uploadMediaAsset },
}));

import { businessGalleryService } from "../BusinessGalleryService";

const BIZ = "biz-1";

function photo(id: string, displayOrder: number, featured = false): Row {
  return {
    id,
    business_id: BIZ,
    image_url: `media://${id}`,
    caption: null,
    display_order: displayOrder,
    is_featured: featured,
    created_at: `2026-12-1${displayOrder}T00:00:00Z`,
    updated_at: `2026-12-1${displayOrder}T00:00:00Z`,
  };
}

function file(name: string): File {
  return new File(["x"], name, { type: "image/jpeg" });
}

beforeEach(() => {
  state.rows = [];
  state.failures = [];
  state.insertSeq = 0;
  vi.clearAllMocks();
  state.uploadMediaAsset.mockImplementation(async (_owner: string, f: File) => ({
    reference: `media://${f.name}`,
  }));
});

describe("upload em lote (284A)", () => {
  it("falha no 2º arquivo desfaz o 1º: galeria volta ao estado anterior", async () => {
    state.rows = [photo("a", 0, true)];
    state.uploadMediaAsset
      .mockResolvedValueOnce({ reference: "media://1.jpg" })
      .mockRejectedValueOnce(new Error("storage fora"));

    await expect(
      businessGalleryService.upload("owner", BIZ, [file("1.jpg"), file("2.jpg")], 1),
    ).rejects.toThrow(/Nenhuma foto deste envio foi mantida/);

    expect(state.rows.map((row) => row.id)).toEqual(["a"]);
  });

  it("se nem desfazer funciona, o erro diz que parte ficou e manda conferir antes de reenviar", async () => {
    state.uploadMediaAsset
      .mockResolvedValueOnce({ reference: "media://1.jpg" })
      .mockRejectedValueOnce(new Error("storage fora"));
    state.failures.push({
      match: (q) => q.op === "delete",
      message: "delete negado",
      remaining: 1,
    });

    await expect(
      businessGalleryService.upload("owner", BIZ, [file("1.jpg"), file("2.jpg")], 0),
    ).rejects.toThrow(/já tinha\(m\) sido adicionada\(s\).*antes de reenviar/s);

    expect(state.rows).toHaveLength(1);
  });

  it("lote íntegro adiciona tudo e a primeira foto de galeria vazia é a capa", async () => {
    await businessGalleryService.upload("owner", BIZ, [file("1.jpg"), file("2.jpg")], 0);
    expect(state.rows.map((row) => [row.display_order, row.is_featured])).toEqual([
      [0, true],
      [1, false],
    ]);
  });
});

describe("capa (284A)", () => {
  it("alvo inexistente falha sem tocar na capa atual", async () => {
    state.rows = [photo("a", 0, true), photo("b", 1)];
    await expect(businessGalleryService.setFeatured(BIZ, "sumiu")).rejects.toThrow(
      /nao encontrada/,
    );
    expect(state.rows.filter((row) => row.is_featured).map((row) => row.id)).toEqual(["a"]);
  });

  it("falha ao destacar o alvo restaura a capa anterior (nunca duas, nunca nenhuma)", async () => {
    state.rows = [photo("a", 0, true), photo("b", 1)];
    state.failures.push({
      match: (q) =>
        q.op === "update" &&
        q.patch?.is_featured === true &&
        q.filters.some((f) => f.kind === "eq" && f.column === "id" && f.value === "b"),
      message: "update negado",
      remaining: 1,
    });

    await expect(businessGalleryService.setFeatured(BIZ, "b")).rejects.toThrow(
      "update negado",
    );
    expect(state.rows.filter((row) => row.is_featured).map((row) => row.id)).toEqual(["a"]);
  });

  it("troca íntegra deixa exatamente uma capa", async () => {
    state.rows = [photo("a", 0, true), photo("b", 1)];
    await businessGalleryService.setFeatured(BIZ, "b");
    expect(state.rows.filter((row) => row.is_featured).map((row) => row.id)).toEqual(["b"]);
  });
});

describe("remoção da capa (284A)", () => {
  it("promove a próxima foto após remover a capa", async () => {
    state.rows = [photo("a", 0, true), photo("b", 1), photo("c", 2)];
    await businessGalleryService.remove(BIZ, "a");
    expect(state.rows.map((row) => row.id)).toEqual(["b", "c"]);
    expect(state.rows.filter((row) => row.is_featured).map((row) => row.id)).toEqual(["b"]);
  });

  it("falha ao promover reporta remoção feita + capa pendente, não 'não removeu'", async () => {
    state.rows = [photo("a", 0, true), photo("b", 1)];
    state.failures.push({
      match: (q) =>
        q.op === "update" &&
        q.patch?.is_featured === true &&
        q.filters.some((f) => f.kind === "eq" && f.column === "id" && f.value === "b"),
      message: "update negado",
      remaining: 1,
    });

    await expect(businessGalleryService.remove(BIZ, "a")).rejects.toThrow(
      /Foto removida, mas não foi possível definir a nova foto de capa/,
    );
    expect(state.rows.map((row) => row.id)).toEqual(["b"]);
  });
});

describe("reordenação (284A)", () => {
  it("falha no meio restaura a ordem original inteira", async () => {
    state.rows = [photo("a", 0, true), photo("b", 1), photo("c", 2)];
    state.failures.push({
      match: (q) =>
        q.op === "update" &&
        q.filters.some((f) => f.kind === "eq" && f.column === "id" && f.value === "a") &&
        q.patch?.display_order === 2,
      message: "update negado",
      remaining: 1,
    });

    await expect(
      businessGalleryService.reorder(BIZ, ["c", "b", "a"]),
    ).rejects.toThrow("update negado");
    expect(
      [...state.rows].sort((x, y) => x.display_order - y.display_order).map((row) => row.id),
    ).toEqual(["a", "b", "c"]);
  });

  it("foto ausente ou repetida falha antes de qualquer escrita", async () => {
    state.rows = [photo("a", 0, true), photo("b", 1)];
    await expect(businessGalleryService.reorder(BIZ, ["b", "sumiu"])).rejects.toThrow(
      /nao encontrada/,
    );
    await expect(businessGalleryService.reorder(BIZ, ["a", "a"])).rejects.toThrow(
      /repetidas/,
    );
    expect(state.rows.map((row) => row.display_order)).toEqual([0, 1]);
  });
});
