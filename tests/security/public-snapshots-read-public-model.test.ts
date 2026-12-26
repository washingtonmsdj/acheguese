import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const DIR = "supabase/migrations";
const FIX = "20261226120000_public_snapshots_read_public_model.sql";
const SNAPSHOTS = [
  "get_public_business_snapshot_by_slug",
  "get_public_gastronomy_snapshot_by_slug",
];
const code = (file: string) =>
  readFileSync(`${DIR}/${file}`, "utf8").replace(/^\s*--.*$/gm, "");

/**
 * Visitante abre a página pública da empresa pelo modelo público. Já voltou a
 * quebrar uma vez: uma migração recriou as funções lendo `business_data`.
 */
describe("snapshots públicos leem o modelo público", () => {
  it("a correção troca a leitura dos dois snapshots sem abrir a tabela privada", () => {
    const fix = code(FIX);
    for (const name of SNAPSHOTS) expect(fix).toContain(`public.${name}(text,text,text,text)`);
    expect(fix).toContain("FROM public.public_business_search bd");
    expect(fix).not.toMatch(/\bGRANT\b|\bPOLICY\b|ROW LEVEL SECURITY|SECURITY DEFINER/i);
    expect(fix).toContain("business_data_must_stay_closed_to_anon");
  });

  it("nenhuma migração posterior recria os snapshots sobre business_data", () => {
    const offenders = readdirSync(DIR)
      .filter((file) => file.endsWith(".sql") && file > FIX)
      .filter((file) => {
        const sql = code(file);
        return (
          SNAPSHOTS.some((name) => new RegExp(`CREATE[^;]*FUNCTION[^;(]*${name}`, "i").test(sql)) &&
          /FROM\s+(?:public\.)?business_data\s/i.test(sql)
        );
      });
    expect(offenders).toEqual([]);
  });

  it("endereço do levantamento só é público enquanto a página não tem dono", () => {
    expect(code(FIX)).toContain(
      "CASE WHEN NEW.metadata->>''custody_status'' = ''directory_unclaimed'' THEN NEW.metadata->''business_address'' END",
    );
  });
});
