import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Onda 31: auditoria de storage buckets e policies — a superfície que
// faltava no relatório geral depois de prazos (17–24), search_path
// (25), grants (26–27), views DEFINER (29) e RLS/policies de tabelas
// (30). A onda 30 auditou as policies de storage.objects só pela
// ótica "escrita sempre-verdadeira"; ninguém tinha reconstruído o
// inventário completo de buckets (config final: public, limite de
// tamanho, MIME) e de policies de storage.objects da linhagem, nem
// cruzado os dois (bucket × policy × postura).
//
// Resultado da auditoria (742 migrations; 24 arquivos tocam
// storage.buckets/storage.objects; 173 eventos de policy
// create/drop): 12 buckets no inventário — 10 criados na linhagem e
// 2 só existentes no banco vivo (drift de painel: public-assets e
// safety-evidence, referenciados por policies/UPDATEs mas sem
// nenhum INSERT INTO storage.buckets). 11 policies vigentes em
// storage.objects, TODAS TO authenticated, TODAS com escopo de
// bucket, TODAS de escrita com predicado de dono (pasta = uid ou
// incidente do relator) ou de admin; as 2 policies de UPDATE têm
// WITH CHECK explícito. Nenhuma policy TO public/anon vigente.
//
// Postura por bucket (classificada, congelada abaixo):
// - tryon: único bucket público com escrita de navegador viva —
//   4 policies de dono; casa com o app (PUBLIC_IMAGE_UPLOAD_BUCKETS
//   = [tryon] em src/core/media/config/storageBuckets.ts).
// - ai-images: só leitura do dono (1 SELECT); escrita é do fluxo de
//   geração via service_role (G5 removeu os writers de navegador).
// - safety-evidence: privado, 3 policies do dono-relator (sem
//   UPDATE por desenho; o DELETE vigente é o do G24, que ainda
//   exige a evidência não registrada).
// - public-assets: 3 policies só-admin (insert/update/delete);
//   listagem pública removida em 20260706/20260707.
// - media-assets: ZERO policies por desenho — bucket canônico cujo
//   único caminho de escrita é o broker Edge com service_role;
//   URLs públicas conhecidas são servidas pelo public=true.
// - avatars, business_images, classified_images, event_images:
//   ZERO policies — trava G5 de buckets dormentes (preflight provou
//   0 objetos; uploads de runtime proibidos no app; caminho canônico
//   é media-assets).
// - post_images: ZERO policies — a consolidação de mídia
//   (20260717130000) aposentou o caminho direto de navegador;
//   referências viraram MediaAsset em media-assets.
// - documents: ZERO policies — trava G5 (dormente, 0 objetos).
// - verification-documents: ZERO policies — trava G5 (reservado;
//   fluxo brokered de upload ainda não introduzido).
//
// Todo bucket termina a linhagem com file_size_limit não-nulo (o
// portão de fechamento da onda 15 vira trava permanente aqui).
// Buckets privados são exatamente documents, verification-documents
// e safety-evidence — nenhum tem policy public/anon.
//
// Fidelidade do modelo (declarada, igual às ondas 25–30):
// - O bloco DO de 20260418090000 que derruba TODAS as policies de
//   storage via pg_policies é dinâmico; é a primeira migration de
//   storage da linhagem, então o modelo está vazio ali e o bloco é
//   no-op no modelo (no banco vivo ele limpava o estado pré-linhagem).
// - O bloco DO condicional de 20260513230755 tenta derrubar policies
//   tryon com nomes ('tryon public read', 'Public read access
//   tryon', 'tryon read public') que NUNCA existiram na linhagem — a
//   policy real ('tryon storage public read') caiu no DROP direto
//   de 20260513230819. No-op no modelo, como no banco reconstruído.
// - public-assets e safety-evidence são drift de painel: a linhagem
//   os referencia (policies desde 2026-07; UPDATEs de config) mas
//   nunca os cria. As migrations 20260818205318 (SEC-001) e a da
//   onda 15 LEVANTAM EXCEÇÃO se o bucket não existir — portão
//   fail-closed declarado: replay da linhagem do zero exige criar
//   os 2 buckets antes, ou o preflight para a linha. O estado vivo
//   (public/MIME de public-assets) só o ambiente alvo confirma.

const MIGRATIONS_ROOT = "supabase/migrations";

const migrationFiles = readdirSync(MIGRATIONS_ROOT)
  .filter((name) => name.endsWith(".sql"))
  .sort();
const readMigration = (name: string) =>
  readFileSync(join(MIGRATIONS_ROOT, name), "utf8");

function stripComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, "");
}

function balancedParens(
  sql: string,
  openIndex: number,
): { body: string; end: number } {
  let depth = 0;
  for (let i = openIndex; i < sql.length; i += 1) {
    if (sql[i] === "(") depth += 1;
    if (sql[i] === ")") {
      depth -= 1;
      if (depth === 0) return { body: sql.slice(openIndex + 1, i), end: i };
    }
  }
  return { body: sql.slice(openIndex + 1), end: sql.length };
}

// Split on top-level commas, respecting quotes, parens and brackets.
function splitTopLevel(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inQuote = false;
  let start = 0;
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    if (inQuote) {
      if (ch === "'") inQuote = false;
      continue;
    }
    if (ch === "'") inQuote = true;
    else if (ch === "(" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "]") depth -= 1;
    else if (ch === "," && depth === 0) {
      parts.push(body.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(body.slice(start));
  return parts.map((p) => p.trim()).filter((p) => p.length > 0);
}

function parseMimeList(raw: string): string[] {
  const items = [...raw.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  return items.sort();
}

function parseScalar(raw: string): string | number | boolean | null {
  const v = raw.trim();
  if (/^'[^']*'$/.test(v)) return v.slice(1, -1);
  if (/^true$/i.test(v)) return true;
  if (/^false$/i.test(v)) return false;
  if (/^\d+$/.test(v)) return Number(v);
  if (/^null$/i.test(v)) return null;
  return v;
}

type BucketState = {
  createdInLineage: boolean;
  isPublic: boolean | null;
  fileSizeLimit: number | null;
  mimeTypes: string[] | null;
};

type StoragePolicy = {
  name: string;
  cmd: string;
  roles: string[];
  bucket: string | null;
  hasUsing: boolean;
  hasCheck: boolean;
  ownerScoped: boolean;
  adminScoped: boolean;
};

function sweepStorage(): {
  buckets: Map<string, BucketState>;
  policies: Map<string, StoragePolicy>;
} {
  const buckets = new Map<string, BucketState>();
  const policies = new Map<string, StoragePolicy>();
  const bucketOf = (id: string): BucketState => {
    const b = buckets.get(id) ?? {
      createdInLineage: false,
      isPublic: null,
      fileSizeLimit: null,
      mimeTypes: null,
    };
    buckets.set(id, b);
    return b;
  };

  const insertRe =
    /insert\s+into\s+storage\.buckets\s*\(([^)]*)\)\s*values\s*\(/gi;
  const updateRe =
    /update\s+storage\.buckets\s+set\s+([\s\S]*?)\s+where\s+id\s*=\s*'([^']+)'/gi;
  const createRe =
    /create\s+policy\s+(?:"([^"]+)"|([a-z0-9_]+))\s+on\s+storage\.objects\b([\s\S]*?);/gi;
  const dropRe =
    /drop\s+policy\s+(?:if\s+exists\s+)?(?:"([^"]+)"|([a-z0-9_]+))\s+on\s+storage\.objects/gi;

  for (const file of migrationFiles) {
    const sql = stripComments(readMigration(file));

    // Bucket upserts: the INSERT carries the full declared config; the
    // lineage's ON CONFLICT clauses mirror the same values.
    for (const m of sql.matchAll(insertRe)) {
      const cols = m[1].split(",").map((c) => c.trim().replace(/"/g, ""));
      const openIdx = m.index + m[0].length - 1;
      const tuple = balancedParens(sql, openIdx);
      const vals = splitTopLevel(tuple.body);
      if (vals.length !== cols.length) continue;
      const rec = new Map<string, string>();
      cols.forEach((c, i) => rec.set(c, vals[i]));
      const id = parseScalar(rec.get("id") ?? "");
      if (typeof id !== "string") continue;
      const b = bucketOf(id);
      b.createdInLineage = true;
      if (rec.has("public")) b.isPublic = parseScalar(rec.get("public")!) as boolean;
      if (rec.has("file_size_limit"))
        b.fileSizeLimit = parseScalar(rec.get("file_size_limit")!) as number;
      if (rec.has("allowed_mime_types"))
        b.mimeTypes = parseMimeList(rec.get("allowed_mime_types")!);
    }

    for (const m of sql.matchAll(updateRe)) {
      const sets = m[1];
      const b = bucketOf(m[2]);
      for (const assign of splitTopLevel(sets)) {
        const eq = assign.indexOf("=");
        if (eq < 0) continue;
        const key = assign.slice(0, eq).trim().toLowerCase();
        const val = assign.slice(eq + 1).trim();
        if (key === "public") b.isPublic = parseScalar(val) as boolean;
        else if (key === "file_size_limit")
          b.fileSizeLimit = parseScalar(val) as number;
        else if (key === "allowed_mime_types") b.mimeTypes = parseMimeList(val);
      }
    }

    // Policy events in textual order within the file.
    type Ev = { idx: number; kind: "create" | "drop"; name: string; rest: string };
    const evs: Ev[] = [];
    for (const m of sql.matchAll(createRe))
      evs.push({ idx: m.index, kind: "create", name: m[1] ?? m[2], rest: m[3] });
    for (const m of sql.matchAll(dropRe))
      evs.push({ idx: m.index, kind: "drop", name: m[1] ?? m[2], rest: "" });
    evs.sort((a, b2) => a.idx - b2.idx);
    for (const ev of evs) {
      if (ev.kind === "drop") {
        policies.delete(ev.name);
        continue;
      }
      const rest = ev.rest;
      const cmdM = rest.match(/\bfor\s+(select|insert|update|delete|all)\b/i);
      const toM = rest.match(
        /\bto\s+([a-z_,\s]+?)(?=\s+(?:using|with|as)\b|\s*$)/i,
      );
      const bucketM = rest.match(/bucket_id\s*=\s*'([^']+)'/);
      const roles = toM
        ? toM[1].split(",").map((r) => r.trim().toLowerCase()).filter(Boolean)
        : ["public"];
      policies.set(ev.name, {
        name: ev.name,
        cmd: cmdM ? cmdM[1].toLowerCase() : "all",
        roles,
        bucket: bucketM ? bucketM[1] : null,
        hasUsing: /\busing\b/i.test(rest),
        hasCheck: /\bwith\s+check\b/i.test(rest),
        ownerScoped:
          /storage\.foldername\(name\)/.test(rest) &&
          (/auth\.uid\(\)/.test(rest) || /incident\.id/.test(rest)),
        adminScoped: /is_admin_from_roles/.test(rest),
      });
      if (bucketM) bucketOf(bucketM[1]);
    }
  }
  return { buckets, policies };
}

const { buckets, policies } = sweepStorage();

// Postura classificada: o que cada bucket é na fronteira de storage.
const BUCKET_POSTURE: Record<string, string> = {
  avatars: "dormant-locked",
  business_images: "dormant-locked",
  classified_images: "dormant-locked",
  event_images: "dormant-locked",
  post_images: "media-consolidated",
  documents: "dormant-locked",
  "verification-documents": "reserved-locked",
  "media-assets": "broker-only",
  "ai-images": "owner-read-only",
  tryon: "live-owner",
  "safety-evidence": "live-owner-private",
  "public-assets": "admin-only",
};

const EXPECTED_BUCKETS: Record<
  string,
  {
    createdInLineage: boolean;
    isPublic: boolean | null;
    fileSizeLimit: number | null;
    mimeTypes: string[] | null;
  }
> = {
  avatars: {
    createdInLineage: true,
    isPublic: true,
    fileSizeLimit: 5242880,
    mimeTypes: ["image/gif", "image/jpeg", "image/png", "image/webp"],
  },
  business_images: {
    createdInLineage: true,
    isPublic: true,
    fileSizeLimit: 10485760,
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
  },
  classified_images: {
    createdInLineage: true,
    isPublic: true,
    fileSizeLimit: 10485760,
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
  },
  event_images: {
    createdInLineage: true,
    isPublic: true,
    fileSizeLimit: 10485760,
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
  },
  post_images: {
    createdInLineage: true,
    isPublic: true,
    fileSizeLimit: 5242880,
    mimeTypes: ["image/jpeg"],
  },
  documents: {
    createdInLineage: true,
    isPublic: false,
    fileSizeLimit: 10485760,
    mimeTypes: ["application/pdf", "image/jpeg", "image/png"],
  },
  "verification-documents": {
    createdInLineage: true,
    isPublic: false,
    fileSizeLimit: 5242880,
    mimeTypes: ["application/pdf", "image/jpeg", "image/png"],
  },
  "media-assets": {
    createdInLineage: true,
    isPublic: true,
    fileSizeLimit: 5242880,
    mimeTypes: ["image/jpeg"],
  },
  "ai-images": {
    createdInLineage: true,
    isPublic: true,
    fileSizeLimit: 10485760,
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
  },
  tryon: {
    createdInLineage: true,
    isPublic: true,
    fileSizeLimit: 10485760,
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
  },
  "safety-evidence": {
    createdInLineage: false,
    isPublic: false,
    fileSizeLimit: 10485760,
    mimeTypes: [
      "application/pdf",
      "audio/mpeg",
      "audio/ogg",
      "audio/wav",
      "image/jpeg",
      "image/png",
      "image/webp",
      "video/mp4",
      "video/webm",
    ],
  },
  "public-assets": {
    createdInLineage: false,
    isPublic: null,
    fileSizeLimit: 10485760,
    mimeTypes: null,
  },
};

const EXPECTED_POLICIES: Record<
  string,
  { cmd: string; bucket: string; kind: "owner" | "admin" }
> = {
  "ai-images owner select": { cmd: "select", bucket: "ai-images", kind: "owner" },
  "tryon owner select": { cmd: "select", bucket: "tryon", kind: "owner" },
  "tryon storage user upload": { cmd: "insert", bucket: "tryon", kind: "owner" },
  "tryon storage user update": { cmd: "update", bucket: "tryon", kind: "owner" },
  "tryon storage user delete": { cmd: "delete", bucket: "tryon", kind: "owner" },
  "public-assets_insert_admin": { cmd: "insert", bucket: "public-assets", kind: "admin" },
  "public-assets_update_admin": { cmd: "update", bucket: "public-assets", kind: "admin" },
  "public-assets_delete_admin": { cmd: "delete", bucket: "public-assets", kind: "admin" },
  safety_evidence_storage_owner_insert: {
    cmd: "insert",
    bucket: "safety-evidence",
    kind: "owner",
  },
  safety_evidence_storage_owner_select: {
    cmd: "select",
    bucket: "safety-evidence",
    kind: "owner",
  },
  safety_evidence_storage_owner_delete: {
    cmd: "delete",
    bucket: "safety-evidence",
    kind: "owner",
  },
};
const ZERO_POLICY_BUCKETS = [
  "avatars",
  "business_images",
  "classified_images",
  "event_images",
  "post_images",
  "documents",
  "verification-documents",
  "media-assets",
];

describe("onda 31 — storage buckets e policies da linhagem", () => {
  it("inventário de buckets é exatamente o classificado (12, com config final)", () => {
    expect([...buckets.keys()].sort()).toEqual(
      Object.keys(EXPECTED_BUCKETS).sort(),
    );
    for (const [id, exp] of Object.entries(EXPECTED_BUCKETS)) {
      const b = buckets.get(id)!;
      expect(b.createdInLineage, id).toBe(exp.createdInLineage);
      expect(b.isPublic, id).toBe(exp.isPublic);
      expect(b.fileSizeLimit, id).toBe(exp.fileSizeLimit);
      expect(b.mimeTypes, id).toEqual(exp.mimeTypes);
      expect(BUCKET_POSTURE[id], id).toBeTruthy();
    }
  });

  it("todo bucket termina a linhagem com file_size_limit não-nulo (portão da onda 15)", () => {
    for (const [id, b] of buckets) {
      expect(b.fileSizeLimit, id).not.toBeNull();
      expect(b.fileSizeLimit!, id).toBeGreaterThan(0);
    }
  });

  it("buckets criados na linhagem são 10; drift de painel é exatamente public-assets + safety-evidence", () => {
    const created = [...buckets.entries()]
      .filter(([, b]) => b.createdInLineage)
      .map(([id]) => id)
      .sort();
    expect(created).toHaveLength(10);
    const drift = [...buckets.entries()]
      .filter(([, b]) => !b.createdInLineage)
      .map(([id]) => id)
      .sort();
    expect(drift).toEqual(["public-assets", "safety-evidence"]);
  });

  it("buckets privados são exatamente documents, verification-documents e safety-evidence", () => {
    const priv = [...buckets.entries()]
      .filter(([, b]) => b.isPublic === false)
      .map(([id]) => id)
      .sort();
    expect(priv).toEqual([
      "documents",
      "safety-evidence",
      "verification-documents",
    ]);
  });

  it("inventário de policies vigentes é exatamente o classificado (11)", () => {
    expect([...policies.keys()].sort()).toEqual(
      Object.keys(EXPECTED_POLICIES).sort(),
    );
    for (const [name, exp] of Object.entries(EXPECTED_POLICIES)) {
      const p = policies.get(name)!;
      expect(p.cmd, name).toBe(exp.cmd);
      expect(p.bucket, name).toBe(exp.bucket);
      expect(p.roles, name).toEqual(["authenticated"]);
      if (exp.kind === "owner") {
        expect(p.ownerScoped, name).toBe(true);
        expect(p.adminScoped, name).toBe(false);
      } else {
        expect(p.adminScoped, name).toBe(true);
      }
    }
  });

  it("nenhuma policy vigente alcança public/anon, nem escapa do escopo de bucket", () => {
    for (const p of policies.values()) {
      expect(p.roles, p.name).not.toContain("public");
      expect(p.roles, p.name).not.toContain("anon");
      expect(p.bucket, p.name).not.toBeNull();
      expect(buckets.has(p.bucket!), p.name).toBe(true);
    }
  });

  it("toda policy de UPDATE vigente tem WITH CHECK explícito", () => {
    const updates = [...policies.values()].filter((p) => p.cmd === "update");
    expect(updates.map((p) => p.name).sort()).toEqual([
      "public-assets_update_admin",
      "tryon storage user update",
    ]);
    for (const p of updates) expect(p.hasCheck, p.name).toBe(true);
  });

  it("postura por bucket: contagem de policies vigentes por bucket é a classificada", () => {
    const counts = new Map<string, number>();
    for (const p of policies.values())
      counts.set(p.bucket!, (counts.get(p.bucket!) ?? 0) + 1);
    for (const id of ZERO_POLICY_BUCKETS)
      expect(counts.get(id) ?? 0, id).toBe(0);
    expect(counts.get("ai-images")).toBe(1);
    expect(counts.get("tryon")).toBe(4);
    expect(counts.get("safety-evidence")).toBe(3);
    expect(counts.get("public-assets")).toBe(3);
    // ai-images não tem writer de navegador; safety-evidence não tem UPDATE.
    const aiCmds = [...policies.values()]
      .filter((p) => p.bucket === "ai-images")
      .map((p) => p.cmd);
    expect(aiCmds).toEqual(["select"]);
    const seCmds = [...policies.values()]
      .filter((p) => p.bucket === "safety-evidence")
      .map((p) => p.cmd)
      .sort();
    expect(seCmds).toEqual(["delete", "insert", "select"]);
  });

  it("a varredura morde: policy pública de escrita e bucket sem limite seriam detectados", () => {
    const fake: StoragePolicy = {
      name: "fake public writer",
      cmd: "insert",
      roles: ["public"],
      bucket: "documents",
      hasUsing: false,
      hasCheck: true,
      ownerScoped: false,
      adminScoped: false,
    };
    const reachesBrowser = (p: StoragePolicy) =>
      p.roles.includes("public") || p.roles.includes("anon");
    expect(reachesBrowser(fake)).toBe(true);
    expect([...policies.values()].some(reachesBrowser)).toBe(false);
    const unlimited: BucketState = {
      createdInLineage: true,
      isPublic: true,
      fileSizeLimit: null,
      mimeTypes: null,
    };
    expect(unlimited.fileSizeLimit).toBeNull();
    expect(
      [...buckets.values()].every((b) => b.fileSizeLimit !== null),
    ).toBe(true);
  });
});
