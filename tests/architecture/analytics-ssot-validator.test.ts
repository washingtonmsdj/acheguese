import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  canonicalContractDrift,
  collectViolations,
  scanSourceContent,
} from "../../tools/architecture/validate-analytics-ssot";

const OTHER = "src/modules/example/Service.ts";
const CANONICAL = "src/core/analytics/AnalyticsService.ts";

const rules = (rel: string, content: string): string[] =>
  scanSourceContent(rel, content).map((v) => v.rule);

describe("analytics SSOT validator — evasões de grafia", () => {
  it.each([
    ["aspas simples", `supabase.from('analytics_events').select('*')`],
    ["aspas duplas", `supabase.from("analytics_sessions").select("*")`],
    ["template literal", "supabase.from(`analytics_events`).select('*')"],
    ["concatenação", `supabase.from('analytics_' + 'events').select('*')`],
    ["concatenação template", "supabase.from(`analytics_` + `sessions`)"],
    ["bracket notation", `supabase['from']('analytics_events')`],
    ["bracket concatenado", `supabase['fr' + 'om']('analytics_events')`],
    ["optional chain", `supabase?.from?.('analytics_events')`],
    ["genérico aninhado", `supabase.from<Record<string, unknown>>('analytics_events')`],
    ["genérico duplo aninhado", `db.from<Map<string, Array<number>>>('analytics_sessions')`],
    ["as const", `supabase.from('analytics_events' as const)`],
    ["parênteses", `supabase.from(('analytics_events'))`],
    ["variável literal", `const t = 'analytics_events'; supabase.from(t)`],
    ["variável as const", `const t = "analytics_sessions" as const; db.from(t)`],
    ["dentro de template expr", "const x = `${supabase.from('analytics_events')}`;"],
    ["comentário antes não esconde", `/* ok */ supabase.from('analytics_events')`],
  ])("detecta tabela de eventos via %s", (_label, content) => {
    expect(rules(OTHER, content)).toContain("direct analytics event/session table access");
  });

  it.each([
    ["rpc template", "db.rpc(`track_analytics_event`, {})"],
    ["rpc concatenação", `db.rpc('get_analytics_' + 'metrics')`],
    ["rpc bracket", `db["rpc"]('get_recent_analytics_events')`],
    ["rpc optional", `db?.rpc?.('track_analytics_event', {})`],
    ["rpc genérico aninhado", `db.rpc<Array<Record<string, unknown>>>('get_analytics_metrics')`],
    ["rpc variável", `const fn = 'track_analytics_event'; db.rpc(fn, {})`],
  ])("detecta RPC direta via %s", (_label, content) => {
    expect(rules(OTHER, content)).toContain("direct platform analytics RPC access");
  });

  it("detecta daily metrics fora do owner em qualquer grafia", () => {
    expect(rules(OTHER, "db.from(`analytics_daily_` + 'metrics')")).toContain(
      "direct analytics daily metrics access",
    );
  });

  it.each([
    ["alias exato", `import { AnalyticsService } from "@/core/analytics/services/AnalyticsService";`],
    ["relativo", `import { AnalyticsService } from "../services/AnalyticsService";`],
    ["relativo com extensão", `import x from "./services/AnalyticsService.ts";`],
    ["extensão js", `import x from "@/core/analytics/services/AnalyticsService.js";`],
    ["backslash", String.raw`import x from "..\\core\\analytics\\services\\AnalyticsService";`],
    ["dynamic import", `const m = await import("../services/AnalyticsService");`],
    ["require", `const m = require("@/core/analytics/services/AnalyticsService");`],
    ["concatenado", `import x from "@/core/analytics/services/" + "AnalyticsService";`],
    ["query", `import x from "@/core/analytics/services/AnalyticsService?used";`],
  ])("detecta import legado via %s", (_label, content) => {
    expect(rules(OTHER, content)).toContain("legacy analytics wrapper import");
  });
});

describe("analytics SSOT validator — controles positivos", () => {
  it.each([
    ["tabela de educação é outra", `supabase.from('education_analytics_events')`],
    ["menção em comentário de linha", `// nunca usar from('analytics_events') direto`],
    ["menção em comentário de bloco", `/* from('analytics_events') é proibido */ const a = 1;`],
    ["import canônico", `import { AnalyticsService } from "@/core/analytics/AnalyticsService";`],
    ["barrel canônico", `import { AnalyticsService } from "@/core/analytics";`],
    ["outro service em services/", `import x from "@/core/analytics/services/PublicViewTrackingService";`],
    ["regex com // não quebra o lexer", String.raw`const re = /https:\/\//; const s = 'ok';`],
  ])("não flagra: %s", (_label, content) => {
    expect(rules(OTHER, content)).toEqual([]);
  });

  it("owner pode daily metrics e RPCs, mas não tabela de eventos", () => {
    expect(
      rules(
        CANONICAL,
        `analyticsDb.from<AnalyticsDailyMetricsRow>("analytics_daily_metrics"); analyticsDb.rpc<string>("track_analytics_event", {})`,
      ),
    ).toEqual([]);
    expect(rules(CANONICAL, "db.from(`analytics_events`)")).toContain(
      "direct analytics event/session table access",
    );
  });
});

describe("analytics SSOT validator — contrato canônico", () => {
  const valid = [
    'analyticsDb.rpc<string>("track_analytics_event", {})',
    'analyticsDb.rpc<AnalyticsMetrics[]>("get_analytics_metrics", {})',
    'analyticsDb.rpc<RecentAnalyticsEvent[]>("get_recent_analytics_events", {})',
    "async f(): Promise<ServiceResult<RecentAnalyticsEvent[]>> {}",
    'from<AnalyticsDailyMetricsRow>("analytics_daily_metrics")',
  ].join("\n");

  it("aceita contrato real em código", () => {
    expect(canonicalContractDrift(valid)).toEqual([]);
  });

  it("token só em comentário não conta", () => {
    const commented = valid
      .split("\n")
      .map((line) => `// ${line}`)
      .join("\n");
    expect(canonicalContractDrift(commented)).toHaveLength(5);
  });

  it("token só dentro de string não conta", () => {
    const inString = `const doc = ${JSON.stringify(valid)};`;
    expect(canonicalContractDrift(inString)).toHaveLength(5);
  });
});

describe("analytics SSOT validator — árvore (fail-closed)", () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  });

  function fixture(files: Record<string, string>): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "analytics-ssot-"));
    roots.push(root);
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(root, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content);
    }
    return root;
  }

  const canonicalBody = [
    'analyticsDb.rpc<string>("track_analytics_event", {})',
    'analyticsDb.rpc<AnalyticsMetrics[]>("get_analytics_metrics", {})',
    'analyticsDb.rpc<RecentAnalyticsEvent[]>("get_recent_analytics_events", {})',
    "type F = () => Promise<ServiceResult<RecentAnalyticsEvent[]>>;",
    'const q = from<AnalyticsDailyMetricsRow>("analytics_daily_metrics");',
  ].join("\n");

  it("árvore mínima válida passa", () => {
    const root = fixture({ [CANONICAL]: canonicalBody, "src/index.ts": "export {};" });
    expect(collectViolations(root)).toEqual([]);
  });

  it("src ausente é violação, não sucesso vazio", () => {
    const root = fixture({ "README.md": "x" });
    expect(collectViolations(root).map((v) => v.rule)).toContain("source tree missing");
  });

  it("src vazio é violação", () => {
    const root = fixture({ "src/.gitkeep": "" });
    expect(collectViolations(root).map((v) => v.rule)).toContain("source tree empty");
  });

  it("bypass em .mts/.js/.jsx/.mjs é escaneado", () => {
    for (const ext of ["mts", "js", "jsx", "mjs", "cjs", "cts"]) {
      const root = fixture({
        [CANONICAL]: canonicalBody,
        [`src/evil.${ext}`]: "db.from('analytics_events')",
      });
      expect(
        collectViolations(root).map((v) => v.rule),
        ext,
      ).toContain("direct analytics event/session table access");
    }
  });

  it("bypass em diretório oculto é escaneado", () => {
    const root = fixture({
      [CANONICAL]: canonicalBody,
      "src/.hidden/evil.ts": "db.rpc('track_analytics_event', {})",
    });
    expect(collectViolations(root).map((v) => v.rule)).toContain(
      "direct platform analytics RPC access",
    );
  });

  it("caminho aposentado como symlink quebrado é violação", () => {
    const root = fixture({ [CANONICAL]: canonicalBody, "src/index.ts": "export {};" });
    fs.mkdirSync(path.join(root, "src/core/analytics/services"), { recursive: true });
    fs.symlinkSync(
      path.join(root, "nao-existe.ts"),
      path.join(root, "src/core/analytics/services/AnalyticsService.ts"),
    );
    expect(collectViolations(root).map((v) => v.rule)).toContain(
      "retired analytics path recreated",
    );
  });

  it("owner canônico como symlink é violação", () => {
    const root = fixture({ "src/real.ts": canonicalBody, "src/index.ts": "export {};" });
    fs.mkdirSync(path.dirname(path.join(root, CANONICAL)), { recursive: true });
    fs.symlinkSync(path.join(root, "src/real.ts"), path.join(root, CANONICAL));
    expect(collectViolations(root).map((v) => v.rule)).toContain(
      "canonical analytics owner is not a regular file",
    );
  });
});
