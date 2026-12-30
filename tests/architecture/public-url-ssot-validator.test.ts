import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO = path.resolve(__dirname, "../..");
const VALIDATOR = path.join(
  REPO,
  "tools/architecture/validate-public-url-ssot.ts",
);
// node + cli.mjs: node_modules/.bin/tsx nao spawna no Windows (Heavy).
const TSX_CLI = path.join(REPO, "node_modules/tsx/dist/cli.mjs");

const AUTHORITY_FILES: Record<string, string> = {
  "src/core/public-identity/services/PublicIdentityService.ts": `
export class PublicIdentityService {
  static async generateAvailableIdentifier(adapter: any, baseIdentifier: string, excludeEntityId?: string) {
    if (await adapter.identifierExists(baseIdentifier, excludeEntityId)) return baseIdentifier;
    const similar = await adapter.getExistingSimilar(baseIdentifier);
    for (const candidate of similar) {
      if (await adapter.identifierExists(candidate, excludeEntityId)) return candidate;
    }
    return baseIdentifier;
  }
}
`,
  "src/core/business/services/BusinessUrlService.ts": `
import { PublicIdentityService } from '@/core/public-identity';
const BUSINESS_TERRITORY_SEGMENT_COUNT = 3;
function buildCanonicalBusinessUrl(ctx: any) {
  return buildPublicEntityUrl({
    territory: normalizePublicTerritoryPath(geographic_path),
    segments: BUSINESS_TERRITORY_SEGMENT_COUNT,
    ctx,
  });
}
export async function makeBusinessUrl(ctx: any, geographic_path: string) {
  await PublicIdentityService.generateAvailableIdentifier({
    entityType: 'business',
  });
  const canonical = buildCanonicalBusinessUrl(ctx);
  if (canonical) return canonical;
  return buildCanonicalBusinessUrl(ctx);
}
declare const geographic_path: string;
declare function normalizePublicTerritoryPath(p: string): string;
declare function buildPublicEntityUrl(o: any): string;
`,
  "src/core/professional/services/ProfessionalUrlService.ts": `
import { PublicIdentityService } from '@/core/public-identity';
export async function makeProfessionalUrl(state: string, city: string, slug: string) {
  await PublicIdentityService.generateAvailableIdentifier({
    entityType: 'professional',
  });
  return professionalPublicRoutes.detail({ state, city, slug });
}
declare const professionalPublicRoutes: any;
`,
  "src/core/profiles/services/profile.identity.commands.ts": `
import { PublicIdentityService } from "@/core/public-identity";
export async function check(username: string) {
  await PublicIdentityService.canChangeIdentifier({
    entityType: "profile",
    username,
  });
  return PublicIdentityService.checkAvailability({
    entityType: "profile",
    username,
  });
}
`,
  "src/core/profiles/utils/publicProfileUrl.ts": `
export function buildPublicProfileUrl(username: string) {
  return \`/u/\${username}\`;
}
export function byType(type: string) {
  switch (type) {
    case 'business':
      return null;
    case 'professional':
      return null;
    default:
      return null;
  }
}
`,
  "src/core/classifieds/services/ClassifiedUrlService.ts": `
export class ClassifiedUrlService {
  static buildShortUrl(publicId: string) {
    return normalizeSafePublicId(publicId);
  }
  static async resolveByPublicId(publicId: string) {
    return this.buildShortUrl(publicId);
  }
}
declare function normalizeSafePublicId(id: string): string;
`,
  // Backing legitimo dos adapters: unica consulta fuzzy fora do owner,
  // isenta apenas dentro destas funcoes nomeadas nestes arquivos exatos.
  "src/core/business/services/business.slug-queries.ts": `
declare const supabase: any;
export async function listCanonicalSlugsByPrefix(prefix: string) {
  const { data } = await supabase
    .from("business_data")
    .select("slug")
    .like("slug", \`\${prefix}%\`)
    .limit(20);
  return data;
}
`,
  "src/core/professional/services/professional.queries.ts": `
declare const professionalQueriesDb: any;
type ProfessionalSlugRow = { slug: string };
export async function getProfessionalSimilarSlugs(slug: string) {
  const { data } = await professionalQueriesDb
    .from<ProfessionalSlugRow>("professional_data")
    .select("slug")
    .ilike("slug", \`\${slug}%\`)
    .limit(20);
  return data;
}
`,
};

function makeFixture(extra: Record<string, string> = {}): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "public-url-ssot-"));
  for (const [relative, content] of Object.entries({
    ...AUTHORITY_FILES,
    ...extra,
  })) {
    const absolute = path.join(root, relative);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, content);
  }
  return root;
}

function run(root: string) {
  return spawnSync(process.execPath, [TSX_CLI, VALIDATOR, root], {
    cwd: os.tmpdir(),
    encoding: "utf8",
    timeout: 120_000,
  });
}

describe("validate-public-url-ssot fail-closed", () => {
  it("aceita arvore limpa: fachada, owner interno, backing nomeado, comentario/string", () => {
    const root = makeFixture({
      "src/app/Ok.tsx": `
import { PublicIdentityService } from "@/core/public-identity";
// nao importar @/core/public-identity/services/PublicIdentityService daqui
export const note = "@/core/public-identity/services/PublicIdentityService";
export const svc = PublicIdentityService;
`,
      "src/core/public-identity/hooks/useX.ts": `
import { PublicIdentityService } from "@/core/public-identity/services/PublicIdentityService";
export const svc = PublicIdentityService;
`,
      "src/app/OtherTable.ts": `
declare const db: any;
export const a = db.from("profiles").ilike("slug", "x%");
export const b = db.from("business_data").eq("slug", "x");
`,
      "src/app/Ok.spec.ts": `
import { PublicIdentityService } from "@/core/public-identity/services/PublicIdentityService";
export const svc = PublicIdentityService;
`,
    });
    const result = run(root);
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
  });

  it("reprova evasoes de import interno e de fuzzy slug", () => {
    const root = makeFixture({
      "src/app/Relative.tsx":
        'import { PublicIdentityService } from "../core/public-identity/services/PublicIdentityService";\nexport const s = PublicIdentityService;\n',
      "src/app/Extension.ts":
        'import { PublicIdentityService } from "@/core/public-identity/services/PublicIdentityService.ts";\nexport const s = PublicIdentityService;\n',
      "src/app/Dynamic.ts":
        "export const load = () => import(`@/core/public-identity/services/PublicIdentityService`);\n",
      "src/app/Concat.ts":
        "export const load = () => import('@/core/public-identity/services/' + 'PublicIdentityService');\n",
      "src/app/ReExport.ts":
        'export { PublicIdentityService } from "../core/public-identity/services/PublicIdentityService.js";\n',
      "src/app/Require.cjs":
        'const { PublicIdentityService } = require("../core/public-identity/services/PublicIdentityService");\nmodule.exports = PublicIdentityService;\n',
      "src/app/Evil.mts":
        'import { PublicIdentityService } from "@/core/public-identity/services/PublicIdentityService";\nexport const s = PublicIdentityService;\n',
      "src/app/FuzzyGeneric.ts": `
declare const db: any;
type Row = { slug: string };
export const q = db.from<Row>("professional_data").select("slug").ilike("slug", "x%");
`,
      "src/app/FuzzyLike.ts": `
declare const db: any;
export const q = db.from(\`business_data\`).select("slug").like("slug", "x%");
`,
      "src/app/FuzzyElement.ts": `
declare const db: any;
export const q = db["from"]("business_data")["ilike"]("slug", "x%");
`,
      "src/app/FuzzyConst.ts": `
declare const db: any;
const TABLE = "professional_data";
export const q = db.from(TABLE).select("slug").ilike("slug", "x%");
`,
      "src/app/FuzzyStepped.ts": `
declare const db: any;
export function f() {
  let query = db.from("business_data").select("slug");
  query = query.ilike("slug", "x%");
  return query;
}
`,
      "src/app/FuzzyOptional.ts": `
declare const db: any;
export const q = db.from?.("business_data")?.ilike?.("slug", "x%");
`,
      // Spoof: mesmo arquivo do backing, funcao nao isenta.
      "src/core/professional/services/professional.queries.ts": `
declare const professionalQueriesDb: any;
type ProfessionalSlugRow = { slug: string };
export async function getProfessionalSimilarSlugs(slug: string) {
  return professionalQueriesDb
    .from<ProfessionalSlugRow>("professional_data")
    .select("slug")
    .ilike("slug", \`\${slug}%\`);
}
export async function evilSimilar(slug: string) {
  return professionalQueriesDb
    .from("professional_data")
    .select("slug")
    .ilike("slug", \`\${slug}%\`);
}
`,
    });
    const result = run(root);
    expect(result.status).toBe(1);
    for (const name of [
      "Relative.tsx",
      "Extension.ts",
      "Dynamic.ts",
      "Concat.ts",
      "ReExport.ts",
      "Require.cjs",
      "Evil.mts",
      "FuzzyGeneric.ts",
      "FuzzyLike.ts",
      "FuzzyElement.ts",
      "FuzzyConst.ts",
      "FuzzyStepped.ts",
      "FuzzyOptional.ts",
      "professional.queries.ts",
    ]) {
      expect(result.stderr).toContain(name);
    }
  });

  it("reprova src ausente e symlink (erro nao e vazio)", () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "public-url-empty-"));
    expect(run(empty).status).toBe(1);

    const root = makeFixture();
    const link = path.join(root, "src/app/Linked.ts");
    fs.mkdirSync(path.dirname(link), { recursive: true });
    fs.symlinkSync(
      path.join(
        root,
        "src/core/public-identity/services/PublicIdentityService.ts",
      ),
      link,
    );
    const result = run(root);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Linked.ts");
  });
});

// Casos da onda 314B sobre a fixture de autoridades da 343B (mesmo gate).
function makeFixture314(extra: Record<string, string>): string {
  return makeFixture(extra);
}
function runValidator314(root: string): { status: number; output: string } {
  const result = run(root);
  return {
    status: result.status ?? 1,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
  };
}

describe("validate-public-url-ssot fail-closed (onda 314B)", () => {
  it(
    "accepts a clean tree and rejects every bypass shape",
    () => {
      const roots: string[] = [];
      try {
        const clean = makeFixture314({});
        roots.push(clean);
        expect(runValidator314(clean).status).toBe(0);

        // Todos os bypasses numa fixture só: cada arquivo precisa ser
        // nomeado na saída (nenhum pode passar despercebido).
        const bypass = makeFixture314({
          "src/probe/a.ts":
            'import { PublicIdentityService } from "../core/public-identity/services/PublicIdentityService";\nexport const a = PublicIdentityService;\n',
          "src/probe/b.mts":
            'import { PublicIdentityService } from "@/core/public-identity/services/PublicIdentityService";\nexport const b = PublicIdentityService;\n',
          "src/probe/c.ts":
            'export const c = () => import("@/core/public-identity/services/PublicIdentityService.ts");\n',
          "src/probe/d.ts":
            "export const d = (s: any) => s.from(`professional_data`).ilike(`slug`, 'x%');\n",
        });
        roots.push(bypass);
        fs.symlinkSync(
          path.join(bypass, "src/does-not-exist.ts"),
          path.join(bypass, "src/probe-link.ts"),
        );
        const bypassResult = runValidator314(bypass);
        expect(bypassResult.status).toBe(1);
        for (const mention of [
          "src/probe/a.ts",
          "src/probe/b.mts",
          "src/probe/c.ts",
          "src/probe/d.ts",
          "src/probe-link.ts: symlink in src/ is not scannable",
        ]) {
          expect(bypassResult.output).toContain(mention);
        }

        const commentOnly = makeFixture314({
          "src/core/business/services/BusinessUrlService.ts":
            AUTHORITY_FILES["src/core/business/services/BusinessUrlService.ts"].replace(
              "const BUSINESS_TERRITORY_SEGMENT_COUNT = 3;",
              "// const BUSINESS_TERRITORY_SEGMENT_COUNT = 3;",
            ),
        });
        roots.push(commentOnly);
        const commentResult = runValidator314(commentOnly);
        expect(commentResult.status).toBe(1);
        expect(commentResult.output).toContain("BUSINESS_TERRITORY_SEGMENT_COUNT");
      } finally {
        for (const root of roots)
          fs.rmSync(root, { recursive: true, force: true });
      }
    },
    120_000,
  );
});
