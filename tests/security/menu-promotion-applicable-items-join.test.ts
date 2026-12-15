import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Gastronomia: applicable_items era UUID[] sem FK em menu_promotions.
// O writer do app conferia a posse, mas a escrita direta na API
// gravava item inexistente/de outro negocio e apagar o item deixava
// id pendurado. A migration 20261212683000 e a fase 1 do desenho:
// tabela de juncao canonica + applicable_scope (all/selected, com
// selected vazio = nenhum item), array mantido como cache
// sincronizado ate a fase 2 auditar ids legados e dropar a coluna.
// Esta trava impede a fase 1 de regredir para array sem FK, de
// promover id invalido a "todos" ou de dropar o array cedo demais.

const MIGRATION =
  "supabase/migrations/20261212683000_menu_promotion_applicable_items_join.sql";
const sql = readFileSync(MIGRATION, "utf8");
const lineage = JSON.parse(
  readFileSync("supabase/migration-lineage-reconciliation.json", "utf8"),
) as {
  forwardPendingVersions: string[];
  additionalForwardMigrations: { version: string; file: string }[];
};

describe("menu_promotion_items join (fase 1)", () => {
  it("juncao tem FKs com cascade e PK composta", () => {
    expect(sql).toContain("CREATE TABLE public.menu_promotion_items");
    expect(sql).toContain(
      "REFERENCES public.menu_promotions(id) ON DELETE CASCADE",
    );
    expect(sql).toContain(
      "REFERENCES public.menu_items(id) ON DELETE CASCADE",
    );
    expect(sql).toContain("PRIMARY KEY (promotion_id, menu_item_id)");
  });

  it("scope distingue todos de selecao vazia fail-closed", () => {
    expect(sql).toContain("applicable_scope");
    expect(sql).toContain("CHECK (applicable_scope IN ('all', 'selected'))");
    // Array legado nao-vazio nasce selected mesmo se todo id for
    // invalido: selected vazio vale para nenhum, nunca para todos.
    expect(sql).toContain("SET applicable_scope = 'selected'");
    expect(sql).toContain(
      "WHERE coalesce(cardinality(applicable_items), 0) > 0",
    );
  });

  it("backfill so migra item existente do proprio negocio", () => {
    expect(sql).toContain("INSERT INTO public.menu_promotion_items");
    expect(sql).toContain("JOIN public.menu_items mi ON mi.id = item_id");
    expect(sql).toContain("AND m.business_id = p.business_id");
    expect(sql).toContain(
      "ON CONFLICT (promotion_id, menu_item_id) DO NOTHING",
    );
  });

  it("escrita direta com item alheio reprova no banco", () => {
    expect(sql).toContain(
      "private.validate_menu_promotion_applicable_items()",
    );
    expect(sql).toContain(
      "private.validate_menu_promotion_item_business()",
    );
    expect(sql).toContain("USING ERRCODE = '23514'");
  });

  it("sincronia nos dois sentidos sem loop de trigger", () => {
    expect(sql).toContain("private.sync_menu_promotion_items_from_array()");
    expect(sql).toContain("private.sync_menu_promotion_array_from_items()");
    expect(sql).toContain("pg_catalog.pg_trigger_depth() > 1");
    // Trigger-only DEFINER revogado: sincronia nao depende da RLS
    // do ator, mas nenhum papel de navegador executa as funcoes.
    expect(sql.match(/SECURITY DEFINER\nSET search_path = ''/g)).toHaveLength(5);
    expect(sql.match(/FROM PUBLIC, anon, authenticated, service_role;/g))
      .toHaveLength(5);
  });

  it("mover item/categoria/menu nao orfana a invariante", () => {
    expect(sql).toContain(
      "private.guard_menu_promotion_item_business_move()",
    );
    expect(sql).toContain(
      "BEFORE UPDATE OF category_id ON public.menu_items",
    );
    expect(sql).toContain(
      "BEFORE UPDATE OF menu_id ON public.menu_categories",
    );
    expect(sql).toContain("BEFORE UPDATE OF business_id ON public.menus");
  });

  it("RLS espelha a promocao e navegador nao tem UPDATE", () => {
    expect(sql).toContain(
      "ALTER TABLE public.menu_promotion_items ENABLE ROW LEVEL SECURITY",
    );
    expect(sql).toContain("private.can_manage_profile(bd.profile_id)");
    expect(sql).toContain(
      "GRANT INSERT, DELETE ON TABLE public.menu_promotion_items TO authenticated",
    );
    expect(sql).not.toContain(
      "GRANT UPDATE ON TABLE public.menu_promotion_items",
    );
    expect(sql).not.toMatch(
      /GRANT[^;]*\b(INSERT|UPDATE|DELETE)\b[^;]*TO anon/,
    );
  });

  it("array nao e dropado na fase 1 e lineage registra a forward", () => {
    expect(sql).not.toMatch(/DROP COLUMN[^;]*applicable_items/);
    expect(lineage.forwardPendingVersions).toContain("20261212683000");
    expect(
      lineage.additionalForwardMigrations.some(
        (entry) =>
          entry.version === "20261212683000" &&
          entry.file ===
            "20261212683000_menu_promotion_applicable_items_join.sql",
      ),
    ).toBe(true);
  });
});
