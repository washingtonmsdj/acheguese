import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// Onda 318B: o gate de Upload SSOT (validate:upload:ssot, roda em CI e no
// build Vercel) só via a grafia exata `supabase.storage`/`optimizeImage(`
// em .ts/.tsx não-oculto, e token obrigatório em comentário satisfazia
// contrato de gateway/owner. Estes casos provam o fail-closed.

const ROOT = process.cwd();
const TSX_CLI = join(ROOT, "node_modules/tsx/dist/cli.mjs");
const VALIDATOR = join(ROOT, "tools/architecture/validate-upload-ssot.ts");

const BASE_FILES: Record<string, string> = {
  "src/core/media/config/storageBuckets.ts": [
    "export const PUBLIC_IMAGE_UPLOAD_BUCKETS = [MEDIA_STORAGE_BUCKETS.TRYON] as const;",
    "export const LEGACY_PUBLIC_IMAGE_BUCKETS = [MEDIA_STORAGE_BUCKETS.BUSINESS_IMAGES, MEDIA_STORAGE_BUCKETS.CLASSIFIED_IMAGES] as const;",
  ].join("\n"),
  "src/core/media/services/MediaService.ts": [
    'export const invoke = () => supabase.functions.invoke("media-assets", {});',
    "type Upload = { bucket: PublicImageUploadBucket; };",
    "export const direct = () => supabase.storage.from('b').upload('p', f);",
  ].join("\n"),
  "src/core/safety/services/SafetyService.ts": "export const s = 1;\n",
  "src/core/safety/services/SafetyEvidenceService.ts": [
    "mediaService.uploadPrivateFile();",
    "mediaService.removePrivateFiles();",
    "mediaService.createPrivateSignedUrl();",
    "const STORAGE_PREFIX = `storage://${BUCKET}/`;",
    "supabase.rpc('register_safety_evidence', {});",
  ].join("\n"),
  "src/shared/utils/imageOptimizer.ts":
    "export async function optimizeImage(file: File) { return file; }\n",
  // navigator.storage (StorageManager) e regex/comentário citando
  // .storage não são acesso ao Storage do Supabase.
  "src/shared/offline.ts": [
    "export const estimate = () => navigator.storage.estimate();",
    "export const sweep = (before: string) => /\\.storage\\s*\\./.test(before);",
    "// supabase.storage.from('b') era o caminho antigo",
  ].join("\n"),
  "supabase/functions/media-assets/index.ts":
    'const MEDIA_ASSET_BUCKET = "media-assets"; a.storage.from(b).upload(); rpc("reserve_media_asset_upload"); rpc("activate_media_asset_upload"); rpc("fail_media_asset_upload");\n',
  "supabase/functions/media-assets-cleanup/index.ts":
    'const MEDIA_ASSET_BUCKET = "media-assets"; a.storage.from(b).remove(); rpc("list_media_asset_orphans"); rpc("mark_media_assets_deleted");\n',
  "supabase/functions/ai-image/index.ts":
    'admin.storage.from("ai-images").upload(x); const path = `${user.id}/a`; from("ai_image_generations");\n',
  "supabase/functions/tryon-generate/index.ts":
    'admin.storage.from("tryon").upload(x); gen.user_id !== user.id; assertTryOnProductImageUrl(gen.product_image_url, user.id);\n',
  "supabase/functions/driver-document-upload/index.ts":
    'const VERIFICATION_DOCUMENTS_BUCKET = "verification-documents"; a.storage.from(b).upload(); q.eq("user_id", authData.user.id); const p = `${profileId}/${documentKind}_${crypto.randomUUID()}`; a.storage.from(b).remove();\n',
  "supabase/functions/health-check/index.ts":
    "requireAdmin(req); supabase.storage.getBucket('media-assets'); canonicalBucketExists;\n",
};

const fixtures: string[] = [];

function makeFixture(extra: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "acheguese-upload-ssot-"));
  fixtures.push(dir);
  for (const [name, content] of Object.entries({ ...BASE_FILES, ...extra })) {
    const filePath = join(dir, name);
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, content);
  }
  return dir;
}

function runValidator(cwd: string): { status: number; output: string } {
  try {
    const output = execFileSync("node", [TSX_CLI, VALIDATOR], {
      cwd,
      encoding: "utf8",
      timeout: 60_000,
    });
    return { status: 0, output };
  } catch (error) {
    const failed = error as {
      status?: number;
      stdout?: string;
      stderr?: string;
    };
    return {
      status: failed.status ?? 1,
      output: `${failed.stdout ?? ""}${failed.stderr ?? ""}`,
    };
  }
}

afterEach(() => {
  for (const dir of fixtures.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("validate-upload-ssot hardening (onda 318B)", () => {
  it("aceita a fixture canônica (controle positivo)", () => {
    const result = runValidator(makeFixture({}));
    expect(result.output).toContain("Upload SSOT validado");
    expect(result.status).toBe(0);
  });

  it.each([
    ["alias de client", "const sb = supabase; sb.storage.from('b').upload(p, f);"],
    ["bracket", "supabase['storage'].from('b').remove(['x']);"],
    ["bracket concatenado", "supabase['stor' + 'age'].from('b').download('x');"],
    ["destructuring", "const { storage } = supabase; storage.from('b').upload(p, f);"],
    ["optional chain", "supabase?.storage.from('b').upload(p, f);"],
    ["quebra de linha", "supabase\n  .storage.from('b').upload(p, f);"],
  ])("reprova storage direto no front via %s", (_label, code) => {
    const result = runValidator(makeFixture({ "src/evil.ts": `${code}\n` }));
    expect(result.status).toBe(1);
    expect(result.output).toContain("Uso direto de storage fora do MediaService");
  });

  it.each([
    ["pasta oculta", "src/.hidden/evil.ts"],
    ["extensão .mts", "src/evil.mts"],
    ["extensão .js", "src/evil.js"],
  ])("varre %s", (_label, path) => {
    const result = runValidator(
      makeFixture({ [path]: "supabase.storage.from('b').upload(p, f);\n" }),
    );
    expect(result.status).toBe(1);
  });

  it.each([
    [
      "import com alias",
      'import { optimizeImage as opt } from "@/shared/utils/imageOptimizer";\nopt(f);',
    ],
    ["chamada com espaço", "optimizeImage (f);"],
    ["optional chain", "optimizeImage?.(f);"],
    ["namespace bracket", "io['optimizeImage'](f);"],
  ])("reprova optimizeImage fora do SSOT via %s", (_label, code) => {
    const result = runValidator(makeFixture({ "src/evil.ts": `${code}\n` }));
    expect(result.status).toBe(1);
    expect(result.output).toContain("Otimização de imagem fora do SSOT");
  });

  it.each([
    ["bracket", "admin['storage'].from('b').upload(p, f);"],
    ["destructuring", "const { storage } = admin; storage.from('b').remove(['x']);"],
  ])("reprova Edge Function não classificada via %s", (_label, code) => {
    const result = runValidator(
      makeFixture({ "supabase/functions/evil-fn/index.ts": `${code}\n` }),
    );
    expect(result.status).toBe(1);
    expect(result.output).toContain("Uso backend de Storage não classificado");
  });

  it.each([
    ["bracket", "bucket['upload'](p, f);"],
    ["optional chain", "bucket.remove?.(['x']);"],
    ["espaço", "bucket.download ('x');"],
    ["bracket concatenado", "bucket['up' + 'load'](p, f);"],
  ])("leitor metadata-only não ganha operação via %s", (_label, code) => {
    const result = runValidator(
      makeFixture({
        "supabase/functions/health-check/index.ts":
          `${BASE_FILES["supabase/functions/health-check/index.ts"]}${code}\n`,
      }),
    );
    expect(result.status).toBe(1);
    expect(result.output).toContain("Leitor backend de Storage");
  });

  it("token de gateway só em comentário não satisfaz o contrato", () => {
    const result = runValidator(
      makeFixture({
        "supabase/functions/media-assets/index.ts": [
          '// const MEDIA_ASSET_BUCKET = "media-assets" .storage .upload(',
          '// "reserve_media_asset_upload" "activate_media_asset_upload" "fail_media_asset_upload"',
          "admin.storage.from('other').download('x');",
        ].join("\n"),
      }),
    );
    expect(result.status).toBe(1);
    expect(result.output).toContain("Gateway backend perdeu sua fronteira");
  });

  it("lista de buckets só em comentário não satisfaz o owner", () => {
    const result = runValidator(
      makeFixture({
        "src/core/media/config/storageBuckets.ts": [
          "// export const PUBLIC_IMAGE_UPLOAD_BUCKETS = [MEDIA_STORAGE_BUCKETS.TRYON] as const;",
          "export const PUBLIC_IMAGE_UPLOAD_BUCKETS = [] as const;",
          "export const LEGACY_PUBLIC_IMAGE_BUCKETS = [MEDIA_STORAGE_BUCKETS.BUSINESS_IMAGES, MEDIA_STORAGE_BUCKETS.CLASSIFIED_IMAGES] as const;",
        ].join("\n"),
      }),
    );
    expect(result.status).toBe(1);
    expect(result.output).toContain("Try-On staging");
  });

  it("diretório de funções ausente reprova em vez de aprovar vazio", () => {
    const dir = makeFixture({});
    rmSync(join(dir, "supabase"), { recursive: true, force: true });
    const result = runValidator(dir);
    expect(result.status).toBe(1);
  });
});
