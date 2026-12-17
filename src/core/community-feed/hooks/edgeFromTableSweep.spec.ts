import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

const MIGRATION = "20261212673000_reconcile_profile_classified_ride_drift_columns.sql";
const deleteAccount = read("supabase/functions/user-delete-account/index.ts");
const sendEmail = read("supabase/functions/send-email/index.ts");
const educationLeadRpc = read("supabase/functions/education-lead-rpc/index.ts");
const adminGetUser = read("supabase/functions/admin-get-user/index.ts");

// Onda 14 — varredura de .from(...) das Edge Functions x tabelas/colunas.
// As ondas 12/13 travaram as RPCs chamadas por src/ e pelas Edge Functions;
// esta estende a mesma trava pras chamadas PostgREST diretas (.from) das
// Edge Functions: toda tabela chamada precisa de definição na linhagem
// (CREATE TABLE / ALTER / VIEW) e toda coluna usada (select, filtros, or,
// insert/update/upsert) precisa existir na definição — ou a tabela é
// drift declarado (existe no banco real, provado pelos tipos gerados, sem
// CREATE na linhagem) e a coluna é conferida contra os tipos gerados.
// Buckets de storage (.storage.from) são outra superfície (lane de
// segurança, onda 15) — aqui só o inventário é travado.

const FROM_RE = /\.from\(\s*['"]([a-z0-9_]+)['"]/g;
const STORAGE_FROM_RE = /storage\s*\.\s*from\(\s*['"]([^'"]+)['"]/g;
const DYNAMIC_FROM_RE = /\.from\(\s*[A-Za-z_$]/g;
const FILTER_RE =
  /\.(eq|neq|gt|gte|lt|lte|like|ilike|is|in|contains|containedBy|order|not)\(\s*['"]([a-z0-9_]+)['"]/g;

function listEdgeSources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      out.push(...listEdgeSources(path));
      continue;
    }
    if (!/\.ts$/.test(entry.name)) continue;
    if (/\.(spec|test)\.ts$/.test(entry.name)) continue;
    out.push(path);
  }
  return out;
}

interface TableUse {
  files: Set<string>;
  columns: Map<string, Set<string>>;
}

function noteColumn(use: TableUse, column: string, origin: string): void {
  if (!use.columns.has(column)) use.columns.set(column, new Set());
  use.columns.get(column)!.add(origin);
}

function parseSelect(use: TableUse, select: string, file: string): void {
  const items: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of select) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      items.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) items.push(current);
  for (const rawItem of items) {
    const item = rawItem.trim();
    if (!item || item === "*") continue;
    if (item.includes("(")) continue; // embed/agregado: outra relação
    if (item === "count") continue;
    let column = item.split("!")[0].trim();
    if (column.includes(":")) column = column.split(":").pop()!.trim();
    column = column.split("::")[0].trim();
    if (/^[a-z0-9_]+$/.test(column)) noteColumn(use, column, `select@${file}`);
  }
}

function parseObjectKeys(
  use: TableUse,
  text: string,
  braceIndex: number,
  file: string,
  kind: string,
): void {
  let depth = 0;
  let i = braceIndex;
  for (; i < text.length; i++) {
    if (text[i] === "{") depth++;
    if (text[i] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  const body = text.slice(braceIndex, i + 1);
  let d = 0;
  let current = "";
  const parts: string[] = [];
  for (const ch of body) {
    if (ch === "{" || ch === "[") {
      d++;
      if (d > 1) current += ch;
      continue;
    }
    if (ch === "}" || ch === "]") {
      d--;
      if (d >= 1) current += ch;
      continue;
    }
    if (ch === "," && d === 1) {
      parts.push(current);
      current = "";
      continue;
    }
    if (d >= 1) current += ch;
  }
  if (current.trim()) parts.push(current);
  for (const rawPart of parts) {
    // comentários dentro do objeto literal não são chaves ("// tabela:
    // explicação" casaria como chave) — fora antes de extrair
    const part = rawPart
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/\/\/[^\n]*/g, " ");
    // chave: valor OU shorthand (subject, category,) — os dois nomeiam coluna
    const keyed = part.match(/(?:^|\s)([a-z0-9_]+)\s*:/);
    const shorthand = part.trim().match(/^([a-z0-9_]+)$/);
    const column = keyed?.[1] ?? shorthand?.[1];
    if (column) noteColumn(use, column, `${kind}@${file}`);
  }
}

function collectCalls(): {
  tables: Map<string, TableUse>;
  buckets: string[];
  dynamicSites: string[];
} {
  const tables = new Map<string, TableUse>();
  const buckets = new Set<string>();
  const dynamicSites: string[] = [];
  for (const file of listEdgeSources("supabase/functions")) {
    const text = read(file);
    STORAGE_FROM_RE.lastIndex = 0;
    for (const match of text.matchAll(STORAGE_FROM_RE)) buckets.add(match[1]);
    FROM_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = FROM_RE.exec(text))) {
      const name = match[1];
      // .storage.from('bucket') não é tabela PostgREST (o '.' da chamada é
      // o início do match; o texto anterior termina em "storage")
      const before = text.slice(Math.max(0, match.index - 40), match.index);
      if (/storage\s*$/.test(before)) continue;
      if (!tables.has(name)) {
        tables.set(name, { files: new Set(), columns: new Map() });
      }
      const use = tables.get(name)!;
      use.files.add(file);
      const rest = text.slice(match.index, match.index + 3000);
      const nextFrom = rest.indexOf(".from(", 10);
      const win = nextFrom > 0 ? rest.slice(0, nextFrom) : rest;
      const select = win.match(/\.select\(\s*['"`]([\s\S]*?)['"`]\s*[,)]/);
      if (select) parseSelect(use, select[1], file);
      FILTER_RE.lastIndex = 0;
      let filter: RegExpExecArray | null;
      while ((filter = FILTER_RE.exec(win))) {
        noteColumn(use, filter[2], `${filter[1]}@${file}`);
      }
      const orMatch = win.match(/\.or\(\s*['"`]([\s\S]*?)['"`]\s*\)/);
      if (orMatch) {
        for (const term of orMatch[1].split(",")) {
          const termMatch = term.trim().match(/^([a-z0-9_]+)\./);
          if (termMatch) noteColumn(use, termMatch[1], `or@${file}`);
        }
      }
      for (const kind of ["insert", "update", "upsert"] as const) {
        const insertMatch = win.match(new RegExp(`\\.${kind}\\(\\s*\\{`));
        if (insertMatch) {
          parseObjectKeys(
            use,
            win,
            insertMatch.index + insertMatch[0].length - 1,
            file,
            kind,
          );
        }
      }
    }
    DYNAMIC_FROM_RE.lastIndex = 0;
    let dynamic: RegExpExecArray | null;
    while ((dynamic = DYNAMIC_FROM_RE.exec(text))) {
      const before = text.slice(Math.max(0, dynamic.index - 40), dynamic.index);
      if (/storage\s*$/.test(before)) {
        dynamicSites.push(`${file} (storage)`);
      } else if (!/(Array|Uint8Array|Object|Number|String)\s*$/.test(before)) {
        dynamicSites.push(file);
      }
    }
  }
  return { tables, buckets: [...buckets].sort(), dynamicSites: dynamicSites.sort() };
}

// ---------- definições na linhagem ----------

function stripSqlComments(sql: string): string {
  let out = "";
  let i = 0;
  let state: "normal" | "sq" | "dq" | "dollar" = "normal";
  let dollarTag = "";
  while (i < sql.length) {
    const ch = sql[i];
    const two = sql.slice(i, i + 2);
    if (state === "normal") {
      if (two === "--") {
        while (i < sql.length && sql[i] !== "\n") i++;
        continue;
      }
      if (two === "/*") {
        i += 2;
        while (i < sql.length && sql.slice(i, i + 2) !== "*/") i++;
        i += 2;
        continue;
      }
      if (ch === "'") {
        state = "sq";
        out += ch;
        i++;
        continue;
      }
      if (ch === '"') {
        state = "dq";
        out += ch;
        i++;
        continue;
      }
      if (ch === "$") {
        const dollar = sql.slice(i).match(/^\$[a-zA-Z0-9_]*\$/);
        if (dollar) {
          state = "dollar";
          dollarTag = dollar[0];
          out += dollar[0];
          i += dollar[0].length;
          continue;
        }
      }
      out += ch;
      i++;
      continue;
    }
    if (state === "sq") {
      out += ch;
      if (ch === "'") {
        if (sql[i + 1] === "'") {
          out += "'";
          i += 2;
          continue;
        }
        state = "normal";
      }
      i++;
      continue;
    }
    if (state === "dq") {
      out += ch;
      if (ch === '"') state = "normal";
      i++;
      continue;
    }
    if (sql.startsWith(dollarTag, i)) {
      out += dollarTag;
      i += dollarTag.length;
      state = "normal";
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

interface TableDef {
  columns: Set<string>;
  view: boolean;
}

function collectLineageDefinitions(): Map<string, TableDef> {
  const defined = new Map<string, TableDef>();
  const def = (name: string): TableDef => {
    if (!defined.has(name)) defined.set(name, { columns: new Set(), view: false });
    return defined.get(name)!;
  };
  const files = readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = stripSqlComments(read(join("supabase/migrations", file)));
    const createRe =
      /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:(\w+)\.)?"?(\w+)"?\s*\(/gi;
    let match: RegExpExecArray | null;
    while ((match = createRe.exec(sql))) {
      if ((match[1] ?? "public").toLowerCase() !== "public") continue;
      const table = def(match[2].toLowerCase());
      let depth = 0;
      let i = match.index + match[0].length - 1;
      const start = i;
      for (; i < sql.length; i++) {
        if (sql[i] === "(") depth++;
        if (sql[i] === ")") {
          depth--;
          if (depth === 0) break;
        }
      }
      const body = sql.slice(start + 1, i);
      let d = 0;
      let current = "";
      const parts: string[] = [];
      for (const ch of body) {
        if (ch === "(") {
          d++;
          current += ch;
          continue;
        }
        if (ch === ")") {
          d--;
          current += ch;
          continue;
        }
        if (ch === "," && d === 0) {
          parts.push(current);
          current = "";
          continue;
        }
        current += ch;
      }
      if (current.trim()) parts.push(current);
      for (const part of parts) {
        const first = part.trim().match(/^"?([a-z0-9_]+)"?/i);
        if (!first) continue;
        const keyword = first[1].toLowerCase();
        if (
          ["primary", "foreign", "unique", "check", "constraint", "exclude", "like"].includes(keyword)
        ) {
          continue;
        }
        table.columns.add(keyword);
      }
    }
    // ALTER TABLE: todas as ações do statement (ADD/DROP/RENAME COLUMN).
    // ALTER sozinho não define tabela: ENABLE RLS / ADD CONSTRAINT sobre
    // tabela sem CREATE na linhagem é sintoma de drift (a migration de
    // reparo de territorial_highlights diz "repair the LIVE schema"), não
    // definição — por isso o statement só muta tabela já criada na linhagem.
    for (const statement of sql.split(";")) {
      const head = statement.match(
        /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:(\w+)\.)?"?(\w+)"?/i,
      );
      if (!head) continue;
      if ((head[1] ?? "public").toLowerCase() !== "public") continue;
      const existing = defined.get(head[2].toLowerCase());
      if (!existing) continue;
      const table = existing;
      const addRe = /ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"?(\w+)"?/gi;
      let action: RegExpExecArray | null;
      while ((action = addRe.exec(statement))) {
        table.columns.add(action[1].toLowerCase());
      }
      const dropRe = /DROP\s+COLUMN\s+(?:IF\s+EXISTS\s+)?"?(\w+)"?/gi;
      while ((action = dropRe.exec(statement))) {
        table.columns.delete(action[1].toLowerCase());
      }
      const renameRe = /RENAME\s+COLUMN\s+"?(\w+)"?\s+TO\s+"?(\w+)"?/gi;
      while ((action = renameRe.exec(statement))) {
        if (table.columns.has(action[1].toLowerCase())) {
          table.columns.delete(action[1].toLowerCase());
          table.columns.add(action[2].toLowerCase());
        }
      }
    }
    const viewRe =
      /CREATE\s+(?:OR\s+REPLACE\s+)?(?:MATERIALIZED\s+)?VIEW\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:(\w+)\.)?"?(\w+)"?/gi;
    while ((match = viewRe.exec(sql))) {
      if ((match[1] ?? "public").toLowerCase() !== "public") continue;
      def(match[2].toLowerCase()).view = true;
    }
    const dropTableRe = /DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:(\w+)\.)?"?(\w+)"?/gi;
    while ((match = dropTableRe.exec(sql))) {
      if ((match[1] ?? "public").toLowerCase() !== "public") continue;
      defined.delete(match[2].toLowerCase());
    }
    // RENAME TO de tabela NÃO é aplicado de propósito: a única ocorrência
    // na linhagem (community_posts -> community_questions, 20260421120000)
    // é condicional a estado vivo (DO block) e os tipos gerados provam que
    // as duas tabelas coexistem no banco real com colunas distintas.
  }
  return defined;
}

// ---------- tipos gerados (contrato do banco real) ----------

function collectGeneratedTypes(): Map<string, Set<string>> {
  const source = read("src/integrations/supabase/types.generated.ts");
  const tables = new Map<string, Set<string>>();
  const tablesBlockRe = /\bTables:\s*\{/g;
  let block: RegExpExecArray | null;
  while ((block = tablesBlockRe.exec(source))) {
    let depth = 0;
    let i = block.index + block[0].length - 1;
    const start = i;
    for (; i < source.length; i++) {
      if (source[i] === "{") depth++;
      if (source[i] === "}") {
        depth--;
        if (depth === 0) break;
      }
    }
    const body = source.slice(start, i + 1);
    const rowRe = /\n {6}"?([a-z0-9_]+)"?: \{\n {8}Row: \{/g;
    let row: RegExpExecArray | null;
    while ((row = rowRe.exec(body))) {
      let d = 0;
      let j = row.index + row[0].length - 1;
      const rowStart = j;
      for (; j < body.length; j++) {
        if (body[j] === "{") d++;
        if (body[j] === "}") {
          d--;
          if (d === 0) break;
        }
      }
      const columns = new Set<string>();
      for (const line of body.slice(rowStart, j + 1).split("\n")) {
        const key = line.match(/^\s+([a-z0-9_]+)\??:/);
        if (key) columns.add(key[1]);
      }
      if (!tables.has(row[1])) tables.set(row[1], columns);
    }
  }
  return tables;
}

// Dívida declarada: tabelas vivas no banco real (tipos gerados) chamadas
// pelas Edge Functions, sem CREATE TABLE na linhagem. Criá-las a partir
// dos tipos exigiria inventar tipos SQL/defaults/FKs sem evidência irmã
// na linhagem — reconciliação deliberada, como a fila migrations-pending
// das ondas 12/13. Se uma ganhar CREATE na linhagem, sai da lista e a
// conferência de colunas passa a ser contra a linhagem.
const DRIFT_TABLES = [
  "banned_users",
  "community_questions",
  "driver_availability",
  "driver_profiles",
  "module_rollouts",
  "operational_verifications",
  "profile_audit_log",
  "territorial_highlights",
  "territory_ai_content",
];

describe("varredura de .from das Edge Functions x tabelas/colunas (onda 14)", () => {
  it(
    "toda tabela chamada pelas Edge Functions é definida na linhagem ou é drift declarado",
    () => {
      const { tables } = collectCalls();
      const defined = collectLineageDefinitions();
      expect(tables.size).toBeGreaterThan(100);
      const missing = [...tables.keys()]
        .filter((name) => !defined.has(name))
        .sort();
      expect(missing).toEqual(DRIFT_TABLES);
    },
    180_000,
  );

  it(
    "as tabelas drift existem nos tipos gerados e as colunas usadas nelas também",
    () => {
      const { tables } = collectCalls();
      const generated = collectGeneratedTypes();
      for (const name of DRIFT_TABLES) {
        expect(generated.has(name), name).toBe(true);
        const typeColumns = generated.get(name)!;
        const use = tables.get(name);
        if (!use) continue;
        for (const column of use.columns.keys()) {
          expect(typeColumns.has(column), `${name}.${column}`).toBe(true);
        }
      }
    },
    180_000,
  );

  it(
    "toda coluna usada em tabela definida na linhagem existe na definição (views fora: colunas vêm da query)",
    () => {
      const { tables } = collectCalls();
      const defined = collectLineageDefinitions();
      const problems: string[] = [];
      for (const [name, use] of [...tables.entries()].sort()) {
        const tableDef = defined.get(name);
        if (!tableDef || tableDef.view) continue;
        if (DRIFT_TABLES.includes(name)) continue;
        for (const [column, origins] of use.columns) {
          if (!tableDef.columns.has(column)) {
            problems.push(`${name}.${column} <- ${[...origins][0]}`);
          }
        }
      }
      expect(problems).toEqual([]);
    },
    180_000,
  );

  it(
    "o inventário de buckets e de .from dinâmico é exatamente o conhecido",
    () => {
      const { buckets, dynamicSites } = collectCalls();
      expect(buckets).toEqual(["ai-images", "tryon"]);
      // driver-document-upload: upload + remove de rollback no bucket
      // privado canônico (G5, sem política de navegador; broker
      // service_role) — inventário atualizado na onda 31, com a
      // identidade do bucket amarrada abaixo p/ a constante não trocar
      // de bucket em silêncio.
      expect(dynamicSites).toEqual([
        "supabase/functions/driver-document-upload/index.ts (storage)",
        "supabase/functions/driver-document-upload/index.ts (storage)",
        "supabase/functions/media-assets-cleanup/index.ts (storage)",
        "supabase/functions/media-assets/index.ts (storage)",
        "supabase/functions/media-assets/index.ts (storage)",
      ]);
      expect(
        read("supabase/functions/driver-document-upload/index.ts"),
      ).toContain(
        'const VERIFICATION_DOCUMENTS_BUCKET = "verification-documents";',
      );
      expect(read("supabase/functions/media-assets/index.ts")).toContain(
        'const MEDIA_ASSET_BUCKET = "media-assets";',
      );
      expect(
        read("supabase/functions/media-assets-cleanup/index.ts"),
      ).toContain('const MEDIA_ASSET_BUCKET = "media-assets";');
    },
    180_000,
  );

  it("a migration reconcilia as colunas drift de profiles, classifieds e ride_requests", () => {
    const migrationSql = read(`supabase/migrations/${MIGRATION}`);
    expect(migrationSql).toContain(
      "ADD COLUMN IF NOT EXISTS suspended boolean NOT NULL DEFAULT false",
    );
    expect(migrationSql).toContain(
      "ADD COLUMN IF NOT EXISTS suspended_until timestamptz",
    );
    expect(migrationSql).toContain(
      "ADD COLUMN IF NOT EXISTS suspension_reason text",
    );
    expect(migrationSql).toContain("ADD COLUMN IF NOT EXISTS seller_id uuid");
    expect(migrationSql).toContain(
      "ADD COLUMN IF NOT EXISTS pickup_address_id uuid",
    );
    expect(migrationSql).toContain("ALTER TABLE public.profiles");
    expect(migrationSql).toContain("ALTER TABLE public.classifieds");
    expect(migrationSql).toContain("ALTER TABLE public.ride_requests");
  });

  it("user-delete-account usa o schema real (business_data, passenger_profile_id, is_active, revoked_reason)", () => {
    expect(deleteAccount).not.toContain(".from('businesses')");
    expect(deleteAccount).toContain(".from('business_data')");
    expect(deleteAccount).toContain("business_name");
    expect(deleteAccount).not.toContain("'passenger_id'");
    expect(deleteAccount).toContain("passenger_profile_id");
    expect(deleteAccount).not.toContain("document_number");
    expect(deleteAccount).not.toContain("deleted_at");
    // user_roles: a revogação é is_active (granted é coluna de
    // user_consents, onde segue legítimo — por isso o recorte é local)
    const rolesSegment = deleteAccount.slice(
      deleteAccount.indexOf(".from('user_roles')"),
      deleteAccount.indexOf(".from('user_roles')") + 600,
    );
    expect(rolesSegment).toContain("is_active: false");
    expect(rolesSegment).not.toContain("granted");
    expect(deleteAccount).not.toContain("is_valid");
    expect(deleteAccount).toContain("revoked_reason: 'Account deletion'");
    expect(deleteAccount).not.toContain("contact_info");
    expect(deleteAccount).not.toContain("cancelled_at");
    expect(deleteAccount).toContain("canceled_at");
    expect(deleteAccount).not.toContain("neighborhood:");
    expect(deleteAccount).toContain("latitude: null");
    expect(deleteAccount).toContain("sender_profile_id");
  });

  it("send-email grava email_logs nas colunas reais (email, template)", () => {
    expect(sendEmail).not.toContain("recipient_email");
    expect(sendEmail).toContain("email: to");
    expect(sendEmail).toContain("template: category");
  });

  it("education-lead-rpc lê is_claimable do read model public_business_search, não de business_data", () => {
    expect(educationLeadRpc).not.toContain('.from("business_data")');
    expect(educationLeadRpc).toContain('.from("public_business_search")');
    expect(educationLeadRpc).toContain('select("id,status,is_claimable")');
  });

  it("admin-get-user ordena role_history por performed_at, a coluna real", () => {
    expect(adminGetUser).not.toContain("changed_at");
    expect(adminGetUser).toContain(".order('performed_at'");
  });
});
