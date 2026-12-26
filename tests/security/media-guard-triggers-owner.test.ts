import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(`supabase/migrations/${file}`, "utf8");
const origin = read("20260715113000_consolidate_public_media_asset_domains.sql");
const fix = read("20261225220000_media_guard_triggers_run_as_owner.sql");

/**
 * O navegador grava direto (com RLS) na galeria e nos classificados. O gatilho
 * dessas tabelas chama uma função que `authenticated` não pode executar, então
 * precisa rodar como dono — sem abrir a função interna para o navegador.
 */
describe("gatilhos de mídia nas tabelas que o navegador grava direto", () => {
  it.each(["guard_business_gallery_media_asset", "guard_classified_media_assets"])(
    "%s roda como dono e continua fechado para chamada direta",
    (name) => {
      expect(origin).toContain(`FUNCTION private.${name}()`);
      expect(fix).toContain(`ALTER FUNCTION private.${name}() SECURITY DEFINER;`);
      expect(fix).toMatch(
        new RegExp(`REVOKE ALL ON FUNCTION private\\.${name}\\(\\)\\s+FROM PUBLIC, anon, authenticated;`),
      );
    },
  );

  it("não libera nada para o navegador nem mexe na RLS", () => {
    const sql = fix.replace(/^--.*$/gm, "");
    expect(sql).not.toMatch(/\bGRANT\b|\bPOLICY\b|ROW LEVEL SECURITY/i);
  });
});
