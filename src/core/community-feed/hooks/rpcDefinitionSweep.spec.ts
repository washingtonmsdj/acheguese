import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

const MIGRATION = "20261212671000_reconcile_missing_app_rpcs.sql";
const migrationSql = read(`supabase/migrations/${MIGRATION}`);
const GUARD_MIGRATION =
  "20261212675000_phase_core_counter_rpc_broker_and_auth_guards.sql";
const guardMigrationSql = read(`supabase/migrations/${GUARD_MIGRATION}`);
const geospatialRepository = read(
  "src/core/geospatial/repositories/GeospatialRepositorySupabase.ts",
);
const metricsService = read("src/core/metrics/services/MetricsService.ts");

// Onda 12 — varredura app x banco (geral, mesma classe da onda 11).
// A onda 11 reconciliou a RPC de detalhe de grupo e registrou a pergunta
// geral: quantas RPCs o app chama sem definição na linhagem? Esta spec é a
// varredura permanente: extrai os nomes chamados em src/ de produção
// (.rpc('...') e o despachante callLooseRpc('...')) e os definidos em
// supabase/migrations, e trava que o conjunto ausente é exatamente a
// dívida declarada — qualquer RPC nova sem migration quebra aqui.

const RPC_CALL_PATTERN = /\.rpc\(\s*['"]([a-z0-9_]+)['"]/g;
const LOOSE_RPC_PATTERN = /callLooseRpc\(\s*['"]([a-z0-9_]+)['"]/g;
const RPC_DEF_PATTERN =
  /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.|private\.)?"?([a-z0-9_]+)"?\s*\(/gi;

function listProductionSources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listProductionSources(path));
      continue;
    }
    if (!/\.tsx?$/.test(entry.name)) continue;
    if (/\.(spec|test)\.tsx?$/.test(entry.name)) continue;
    if (entry.name === "types.generated.ts") continue;
    out.push(path);
  }
  return out;
}

function collectCalledRpcs(): Map<string, string[]> {
  const called = new Map<string, string[]>();
  for (const file of listProductionSources("src")) {
    const text = read(file);
    for (const pattern of [RPC_CALL_PATTERN, LOOSE_RPC_PATTERN]) {
      pattern.lastIndex = 0;
      for (const match of text.matchAll(pattern)) {
        const name = match[1];
        const files = called.get(name) ?? [];
        files.push(file);
        called.set(name, files);
      }
    }
  }
  return called;
}

function collectDefinedRpcs(): Map<string, string[]> {
  const defined = new Map<string, string[]>();
  for (const file of readdirSync("supabase/migrations")) {
    if (!file.endsWith(".sql")) continue;
    const text = read(`supabase/migrations/${file}`);
    for (const match of text.matchAll(RPC_DEF_PATTERN)) {
      const name = match[1].toLowerCase();
      const files = defined.get(name) ?? [];
      files.push(file);
      defined.set(name, files);
    }
  }
  return defined;
}

// Dívida declarada: increment_metric é a única RPC chamada sem definição
// que esta onda NÃO reconcilia — o único alvo provado é metrics_history
// (série temporal; nenhuma tabela de valor corrente na linhagem nem nos
// tipos gerados), então a semântica de acúmulo não é inventada. Quando
// alguém defini-la, este teste falha e a dívida sai da lista.
const KNOWN_MISSING = ["increment_metric"];

const RECONCILED = [
  "increment_ride_view_count",
  "decrement_ride_seats",
  "increment_banner_views",
  "increment_banner_clicks",
  "increment_promotion_usage",
  "resolve_point_to_location",
  "resolve_point_to_location_with_fallback",
];

describe("varredura de RPCs app x banco (onda 12)", () => {
  it(
    "toda RPC chamada pelo app tem definição na linhagem, exceto a dívida declarada",
    () => {
      const called = collectCalledRpcs();
      const defined = collectDefinedRpcs();
      expect(called.size).toBeGreaterThan(100);
      const missing = [...called.keys()]
        .filter((name) => !defined.has(name))
        .sort();
      expect(missing).toEqual(KNOWN_MISSING);
    },
    180_000,
  );

  it(
    "a dívida declarada segue real: increment_metric é chamada e não definida",
    () => {
      expect(metricsService).toContain('"increment_metric"');
      const defined = collectDefinedRpcs();
      expect(defined.has("increment_metric")).toBe(false);
    },
    180_000,
  );

  it(
    "as RPCs reconciliadas nascem nesta migration; só as duas escritas com guarda são redefinidas na delta Phase Core",
    () => {
      const defined = collectDefinedRpcs();
      const redefinedWithGuard = new Set([
        "decrement_ride_seats",
        "increment_promotion_usage",
      ]);
      for (const name of RECONCILED) {
        expect(defined.get(name), name).toEqual(
          redefinedWithGuard.has(name)
            ? [MIGRATION, GUARD_MIGRATION]
            : [MIGRATION],
        );
      }
    },
    180_000,
  );

  it("Phase Core: contadores só via broker e escritas sensíveis com guarda", () => {
    for (const name of [
      "increment_ride_view_count",
      "increment_banner_views",
      "increment_banner_clicks",
    ]) {
      expect(guardMigrationSql).toContain(
        `REVOKE ALL ON FUNCTION public.${name}(UUID) FROM anon;`,
      );
      expect(guardMigrationSql).toContain(
        `GRANT EXECUTE ON FUNCTION public.${name}(UUID) TO service_role;`,
      );
    }
    expect(guardMigrationSql).toContain("auth.uid() IS NULL");
    expect(guardMigrationSql).toContain(
      "public.is_admin(auth.uid())",
    );
    expect(guardMigrationSql).toContain(
      "REVOKE ALL ON FUNCTION public.decrement_ride_seats(UUID) FROM anon;",
    );
    expect(guardMigrationSql).toContain(
      "REVOKE ALL ON FUNCTION public.increment_promotion_usage(UUID) FROM anon;",
    );
  });

  it("contadores: colunas provadas, piso da CHECK de assentos e limite da promoção", () => {
    expect(migrationSql).toContain("share_view_count = share_view_count + 1");
    expect(migrationSql).toContain("available_seats = available_seats - 1");
    expect(migrationSql).toContain("AND available_seats > 1");
    expect(migrationSql).toContain("view_count = COALESCE(view_count, 0) + 1");
    expect(migrationSql).toContain(
      "click_count = COALESCE(click_count, 0) + 1",
    );
    expect(migrationSql).toContain("usage_count = COALESCE(usage_count, 0) + 1");
    expect(migrationSql).toContain("OR COALESCE(usage_count, 0) < usage_limit");
  });

  it("tabelas de drift têm guarda de ausência nomeada, sem CREATE TABLE inventado", () => {
    expect(migrationSql).toContain(
      "app_rpcs_reconcile_missing_table: public.banners",
    );
    expect(migrationSql).toContain(
      "app_rpcs_reconcile_missing_table: public.promotions",
    );
    expect(migrationSql).toContain("to_regclass('public.banners')");
    expect(migrationSql).toContain("to_regclass('public.promotions')");
    expect(migrationSql).not.toContain("CREATE TABLE");
  });

  it("leituras são INVOKER e escritas são DEFINER com search_path travado", () => {
    const invokerCount = migrationSql.match(/SECURITY INVOKER/g) ?? [];
    const definerCount = migrationSql.match(/SECURITY DEFINER/g) ?? [];
    expect(invokerCount.length).toBe(2);
    expect(definerCount.length).toBe(5);
    // can_channel_publish_in_location já é canônica na linhagem
    // (20260515090000, canal ativo + can_publish): esta migration não a
    // redefine — recriá-la sem o status regrediria o contrato.
    expect(migrationSql).not.toContain(
      "FUNCTION public.can_channel_publish_in_location",
    );
  });

  it("resolve: contenção no estoque da rpc vigente e fallback por canonical_lat/lng a 0.5", () => {
    expect(migrationSql).toContain("target_location_type TEXT DEFAULT 'district'");
    expect(migrationSql).toContain("FROM public.neighborhood_boundaries nb");
    expect(migrationSql).toContain("'boundary_containment'::TEXT");
    expect(migrationSql).toContain("'proximity_fallback'::TEXT");
    expect(migrationSql).toContain("0.5::DOUBLE PRECISION");
    expect(migrationSql).toContain("l.canonical_lat IS NOT NULL");
  });

  it("o app chama resolve com o nome de argumento do banco (target_location_type)", () => {
    expect(geospatialRepository).toContain(
      "target_location_type: location_type",
    );
    expect(geospatialRepository).not.toContain("        location_type,\n");
  });
});
