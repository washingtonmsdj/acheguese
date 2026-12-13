import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin onda 8: paginacao real da fila de Qualidade de Dados.
// A onda 7 so avisava o truncamento: a RPC
// list_business_profile_correction_queue limitava a 50 linhas e nao
// devolvia total, entao as correcoes mais antigas de um estado eram
// inalcancaveis pela tela. A onda 8 amplia a RPC (migration
// 20261212540000) com p_offset e total_count exato do filtro, o
// servico devolve a pagina (itens + total + totalPages) e a pagina
// usa AdminPagination com reset/clamp de pagina.

const rpcMock = vi.hoisted(() => vi.fn());

vi.mock("@/integrations/supabase", () => ({
  supabase: { rpc: rpcMock },
}));

import {
  BUSINESS_PROFILE_CORRECTION_QUEUE_LIMIT,
  BusinessProfileCorrectionService,
  normalizeBusinessProfileCorrectionQueuePagination,
} from "../BusinessProfileCorrectionService";

const MIGRATION_PATH = resolve(
  process.cwd(),
  "supabase/migrations/20261212540000_paginate_business_profile_correction_queue.sql",
);

function readMigration(): string {
  return readFileSync(MIGRATION_PATH, "utf8");
}

describe("paginacao da fila — normalizacao (onda 8)", () => {
  it("padrao: limite 50 (teto da RPC) e offset 0", () => {
    expect(normalizeBusinessProfileCorrectionQueuePagination()).toEqual({
      limit: BUSINESS_PROFILE_CORRECTION_QUEUE_LIMIT,
      offset: 0,
    });
  });

  it("limite e clampado para 1..50 e offset para 0..10000, sempre inteiros", () => {
    expect(normalizeBusinessProfileCorrectionQueuePagination(0, -5)).toEqual({
      limit: 1,
      offset: 0,
    });
    expect(
      normalizeBusinessProfileCorrectionQueuePagination(500, 999999),
    ).toEqual({ limit: 50, offset: 10000 });
    expect(normalizeBusinessProfileCorrectionQueuePagination(20.9, 40.7)).toEqual({
      limit: 20,
      offset: 40,
    });
  });

  it("valores nao finitos caem no padrao, nunca viram NaN na RPC", () => {
    expect(
      normalizeBusinessProfileCorrectionQueuePagination(
        Number.NaN,
        Number.POSITIVE_INFINITY,
      ),
    ).toEqual({ limit: BUSINESS_PROFILE_CORRECTION_QUEUE_LIMIT, offset: 0 });
  });
});

describe("paginacao da fila — servico (onda 8)", () => {
  beforeEach(() => {
    rpcMock.mockReset();
  });

  it("listQueue envia status, limit e offset a RPC ampliada", async () => {
    rpcMock.mockResolvedValue({ data: [], error: null });
    await BusinessProfileCorrectionService.listQueue("pending", 50, 100);
    expect(rpcMock).toHaveBeenCalledWith(
      "list_business_profile_correction_queue",
      { p_status: "pending", p_limit: 50, p_offset: 100 },
    );
  });

  it("devolve itens sem total_count, total exato e totalPages", async () => {
    const rows = Array.from({ length: 50 }, (_, i) => ({
      id: `id-${i}`,
      total_count: 137,
    }));
    rpcMock.mockResolvedValue({ data: rows, error: null });

    const page = await BusinessProfileCorrectionService.listQueue("pending");
    expect(page.items).toHaveLength(50);
    expect(page.items[0]).not.toHaveProperty("total_count");
    expect(page.total).toBe(137);
    expect(page.limit).toBe(50);
    expect(page.offset).toBe(0);
    expect(page.totalPages).toBe(3);
  });

  it("pagina alem do fim: a linha sentinela so com total vira pagina vazia com total", async () => {
    rpcMock.mockResolvedValue({
      data: [{ id: null, total_count: 75 }],
      error: null,
    });

    const page = await BusinessProfileCorrectionService.listQueue(
      "applied",
      50,
      100,
    );
    expect(page.items).toEqual([]);
    expect(page.total).toBe(75);
    expect(page.totalPages).toBe(2);
  });

  it("total_count textual e saneado; fila vazia tem total 0 e 1 pagina", async () => {
    rpcMock.mockResolvedValue({
      data: [{ id: "id-1", total_count: "51" }],
      error: null,
    });
    const page = await BusinessProfileCorrectionService.listQueue("pending");
    expect(page.total).toBe(51);

    rpcMock.mockResolvedValue({ data: [], error: null });
    const empty = await BusinessProfileCorrectionService.listQueue("pending");
    expect(empty).toMatchObject({ items: [], total: 0, totalPages: 1 });
  });
});

describe("paginacao da fila — migration (onda 8)", () => {
  it("amplia a RPC com p_offset e total_count, sem reabrir a assinatura antiga", () => {
    const sql = readMigration();
    expect(sql).toContain(
      "DROP FUNCTION IF EXISTS public.list_business_profile_correction_queue(",
    );
    expect(sql).toContain("p_offset integer DEFAULT 0");
    expect(sql).toContain("total_count bigint");
    expect(sql).toContain("count(*)::bigint AS total_count");
    expect(sql).toContain("OFFSET v_offset");
    expect(sql).toContain("LIMIT v_limit");
  });

  it("mantem o portao de admin e os grants da assinatura nova", () => {
    const sql = readMigration();
    expect(sql).toContain("private.is_admin_user(auth.uid())");
    expect(sql).toContain(
      "GRANT EXECUTE ON FUNCTION public.list_business_profile_correction_queue(",
    );
    expect(sql).toContain("text, integer, integer");
    expect(sql).toContain("TO authenticated, service_role");
  });

  it("ordena pela mesma chave estavel da onda G6 (created_at, id)", () => {
    const sql = readMigration();
    expect(sql).toContain("ORDER BY f.created_at DESC, f.id DESC");
  });
});

describe("paginacao da fila — pagina (onda 8)", () => {
  it("AdminDataQuality usa AdminPagination e nao fala mais em truncamento", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/modules/admin/pages/AdminDataQuality.tsx"),
      "utf8",
    );
    expect(source).toContain("AdminPagination");
    expect(source).toContain("totalItems={total}");
    expect(source).not.toContain("isBusinessProfileCorrectionQueueTruncated");
    expect(source).not.toContain("Fila possivelmente truncada");
  });
});
