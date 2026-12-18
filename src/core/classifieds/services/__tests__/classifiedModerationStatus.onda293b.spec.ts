import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Onda 293B — status de moderação (pending/rejected) não é do dono.
 *
 * Antes: painel do detalhe oferecia Reativar/Pausar/Vendido e a tela de
 * edição exibia "Ativo" para anúncio pending (select sem a opção), e as
 * mutations atualizavam só por id+seller — o dono se autoaprovava.
 * Salvar edição sem tocar no select enviava status=pending e quebrava
 * no write-model. Agora: SSOT CLASSIFIED_OWNER_STATUSES, mutations com
 * guarda de status atual, UI sem transição e edição preservando a
 * decisão da moderação.
 */

const calls: Array<[string, ...unknown[]]> = [];
let result: { data: unknown; error: unknown } = { data: null, error: null };

vi.mock("@/integrations/supabase", () => ({
  supabase: {
    from: (table: string) => {
      calls.push(["from", table]);
      const builder: Record<string, unknown> = {};
      for (const method of ["update", "eq", "in", "select"]) {
        builder[method] = (...args: unknown[]) => {
          calls.push([method, ...args]);
          return builder;
        };
      }
      builder.then = (resolve: (v: unknown) => void) => resolve(result);
      builder.maybeSingle = async () => result;
      builder.single = async () => result;
      return builder;
    },
  },
}));

import {
  deleteClassified,
  markAsSold,
  reactivateClassified,
  updateClassified,
} from "../classifieds.mutations";
import {
  CLASSIFIED_OWNER_STATUSES,
  isClassifiedOwnerStatus,
} from "../../constants/statuses";

const row = {
  id: "c1", title: "Mesa", titulo: null, description: "Boa", price: 10,
  category: "moveis", category_id: null, subcategory_id: null,
  condition: "good", photos: [], seller_id: "s1", profile_id: null,
  slug: "mesa", public_id: "abc", location_id: "l1", status: "active",
  is_active: true, is_featured: false, latitude: null, longitude: null,
  point: null, reach: null, created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z", seller: null, territory: { id: "l1", name: "Pituba", slug: "pituba", type: "district", parent_id: null, geographic_path: "/pituba" },
  classified_categories: null, classified_subcategories: null,
};

beforeEach(() => {
  calls.length = 0;
  result = { data: row, error: null };
});

describe("onda 293B — moderação não é autoaprovável", () => {
  it("SSOT: só active/inactive/sold são do dono", () => {
    expect([...CLASSIFIED_OWNER_STATUSES]).toEqual(["active", "inactive", "sold"]);
    expect(isClassifiedOwnerStatus("pending")).toBe(false);
    expect(isClassifiedOwnerStatus("rejected")).toBe(false);
    expect(isClassifiedOwnerStatus(undefined)).toBe(false);
    expect(isClassifiedOwnerStatus("active")).toBe(true);
  });

  it("reactivate/markAsSold guardam o status atual (pending não passa)", async () => {
    await reactivateClassified("c1", "s1");
    expect(calls).toContainEqual(["in", "status", ["active", "inactive", "sold"]]);
    calls.length = 0;
    await markAsSold("c1", "s1");
    expect(calls).toContainEqual(["in", "status", ["active", "inactive", "sold"]]);
    // delete pending->inactive->reactivate seria autoaprovação em 2 passos
    calls.length = 0;
    result = { data: [{ id: "c1" }], error: null };
    await deleteClassified("c1", "s1");
    expect(calls).toContainEqual(["in", "status", ["active", "inactive", "sold"]]);
  });

  it("0 linhas na transição = erro explícito, nunca sucesso falso", async () => {
    result = { data: null, error: null };
    await expect(reactivateClassified("c1", "s1")).rejects.toThrow(/moderação/);
    await expect(markAsSold("c1", "s1")).rejects.toThrow(/moderação/);
  });

  it("update com status guarda; sem status edita conteúdo preservando moderação", async () => {
    await updateClassified("c1", "s1", { status: "inactive" });
    expect(calls).toContainEqual(["in", "status", ["active", "inactive", "sold"]]);
    calls.length = 0;
    await updateClassified("c1", "s1", { title: "Mesa nova" });
    expect(calls.some(([m]) => m === "in")).toBe(false);
    expect(calls).toContainEqual(["update", { title: "Mesa nova" }]);
  });

  it("UI: painel sem botões e edição sem enviar status de moderação", () => {
    const panel = readFileSync(
      "src/modules/classifieds/pages/ClassificadoDetailPageSections.tsx", "utf8");
    expect(panel).toContain("moderationLocked");
    expect(panel).toContain("Status definido pela moderação");
    const edit = readFileSync(
      "src/modules/classifieds/pages/EditarClassificadoPage.tsx", "utf8");
    expect(edit).toContain("isClassifiedOwnerStatus(status) ? status : undefined");
    expect(edit).toContain('value="pending"');
    expect(edit).not.toContain('|| "active"');
  });
});
