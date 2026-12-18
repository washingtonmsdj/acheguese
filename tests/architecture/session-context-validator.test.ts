import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  AMBIGUOUS_IDENTIFIERS,
  collectSourceFiles,
  parseCanonicalBoundary,
  scanSource,
  validateTree,
} from "../../tools/architecture/validate-session-context";

/**
 * Onda 332B — gate de sessão só via grafia exata.
 *
 * O scanner anterior (regex por linha, só .ts/.tsx) deixava passar código
 * após comentário de bloco na mesma linha, construção do nome proibido
 * por concatenação/template, identificador com escape unicode, arquivos
 * .mts/.js/.generated.ts e tudo sob diretório `dist`; flagrava menção em
 * comentário inline, resolvia src/ pelo cwd (árvore vazia = "válida") e
 * duplicava a lista proibida sem conferir com canonical-boundary.ts —
 * cujo ProhibitedIdentifier listava os nomes qualificados, idêntico ao
 * QualifiedIdentifier.
 */

const scan = (source: string) => scanSource(source, "src/fixture.ts");
const ambiguous = (source: string) =>
  scan(source).violations.map((v) => v.identifier);
const regressions = (source: string) =>
  scan(source).regressions.map((v) => v.symbol);

describe("session-context validator: evasões fechadas", () => {
  it("código após comentário de bloco na mesma linha é escaneado", () => {
    expect(ambiguous("/* x */ export const author_id = 1;")).toEqual([
      "author_id",
    ]);
    expect(regressions("/* x */ useAuthContext();")).toEqual([
      "useAuthContext",
    ]);
  });

  it("construção por concatenação e template é avaliada", () => {
    expect(ambiguous("export const v = row['author' + '_id'];")).toEqual([
      "author_id",
    ]);
    expect(ambiguous("export const v = row[`author_${'id'}`];")).toEqual([
      "author_id",
    ]);
    expect(regressions("mod['useAuth' + 'Context']();")).toEqual([
      "useAuthContext",
    ]);
    expect(
      ambiguous("const P = 'author_'; export const v = row[P + 'id'];"),
    ).toEqual(["author_id"]);
    expect(ambiguous("export const v = row[`author_${suffix}`];")).toEqual([
      "author_id",
    ]);
    expect(ambiguous("export const v = row[`author${suffix}`];")).toEqual([
      "author_id",
      "authorId",
    ]);
  });

  it("identificador com escape unicode é decodificado", () => {
    expect(ambiguous("export const author\\u005fid = 1;")).toEqual([
      "author_id",
    ]);
    expect(ambiguous("export const author\\u{49}d = 1;")).toEqual([
      "authorId",
    ]);
  });

  it("literal exato, lista de campos e filtro PostgREST são flagrados", () => {
    expect(ambiguous("query.select('id, author_id');")).toEqual([
      "author_id",
    ]);
    expect(ambiguous("query.eq('author_id', id);")).toEqual(["author_id"]);
    expect(ambiguous("const f = 'author_id.eq.' + id;")).toEqual([
      "author_id",
    ]);
    expect(regressions("const name = 'useAuthContext';")).toEqual([
      "useAuthContext",
    ]);
  });

  it("menção em comentário/prosa e nome qualificado não flagra", () => {
    expect(ambiguous("export const ok = 1; // author_id mencionado")).toEqual(
      [],
    );
    expect(
      ambiguous("/* Não usar colunas genéricas como \"owner_id\". */\nexport const x = 1;"),
    ).toEqual([]);
    expect(
      ambiguous("export const msg = 'Não use author_id aqui, por favor.';"),
    ).toEqual([]);
    expect(
      ambiguous("export const author_profile_id = row.authorProfileId;"),
    ).toEqual([]);
    expect(ambiguous("export const author_id_old = 1;")).toEqual([]);
    expect(regressions("export const s = 'useAuthContext foi removido';")).toEqual(
      [],
    );
  });

  it("prototype não vira violação (constructor/toString)", () => {
    expect(ambiguous("export const a = row.constructor; const b = x.toString();")).toEqual(
      [],
    );
  });
});

describe("session-context validator: walk e SSOT", () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) {
      rmSync(root, { recursive: true, force: true });
    }
  });

  function fixtureTree(files: Record<string, string>): string {
    const root = mkdtempSync(join(process.cwd(), ".tmp-session-validator-"));
    roots.push(root);
    const canonical = readFileSync(
      "src/core/session/types/canonical-boundary.ts",
      "utf-8",
    );
    const canonicalDir = join(root, "src/core/session/types");
    mkdirSync(canonicalDir, { recursive: true });
    writeFileSync(join(canonicalDir, "canonical-boundary.ts"), canonical);
    for (const [rel, content] of Object.entries(files)) {
      const full = join(root, rel);
      mkdirSync(join(full, ".."), { recursive: true });
      writeFileSync(full, content);
    }
    return root;
  }

  it("escaneia .mts/.js/.generated.ts e diretório dist", () => {
    const root = fixtureTree({
      "src/a.mts": "export const author_id = 1;",
      "src/b.js": "export const ownerId = 1;",
      "src/c.generated.ts": "export const creator_id = 1;",
      "src/dist/d.ts": "export const driver_id = 1;",
      "src/e.tsx": "export const senderProfileId = 1;",
    });
    const result = validateTree(root);
    expect(result.structural).toEqual([]);
    expect(result.violations.map((v) => v.identifier).sort()).toEqual([
      "author_id",
      "creator_id",
      "driver_id",
      "ownerId",
    ]);
    expect(result.filesScanned).toBe(6);
  });

  it("src ausente/vazio é estrutural, nunca válido", () => {
    const root = mkdtempSync(join(process.cwd(), ".tmp-session-validator-"));
    roots.push(root);
    const result = validateTree(root);
    expect(result.structural.length).toBeGreaterThan(0);
    expect(result.filesScanned).toBe(0);
  });

  it("symlink de diretório e symlink quebrado são estruturais", () => {
    const root = fixtureTree({ "src/ok.ts": "export const x = 1;" });
    symlinkSync(join(root, "src"), join(root, "src/linked"), "dir");
    symlinkSync(join(root, "src/ausente.ts"), join(root, "src/broken.ts"));
    const { structural } = collectSourceFiles(join(root, "src"));
    expect(structural.some((m) => m.includes("symlinked directory"))).toBe(
      true,
    );
    expect(structural.some((m) => m.includes("broken symlink"))).toBe(true);
  });

  it("mapa de sugestões confere com as uniões canônicas reais", () => {
    const canonical = readFileSync(
      "src/core/session/types/canonical-boundary.ts",
      "utf-8",
    );
    const { prohibited, qualified } = parseCanonicalBoundary(canonical);
    expect([...prohibited].sort()).toEqual(
      Object.keys(AMBIGUOUS_IDENTIFIERS).sort(),
    );
    expect([...qualified].sort()).toEqual(
      Object.values(AMBIGUOUS_IDENTIFIERS).sort(),
    );
    // Proibido e qualificado são conjuntos disjuntos (antes eram idênticos).
    expect(prohibited.filter((name) => qualified.includes(name))).toEqual([]);
  });

  it("canonical adulterado reprova estruturalmente", () => {
    const root = fixtureTree({ "src/ok.ts": "export const x = 1;" });
    const canonicalPath = join(
      root,
      "src/core/session/types/canonical-boundary.ts",
    );
    writeFileSync(
      canonicalPath,
      readFileSync(canonicalPath, "utf-8").replace(
        '"author_id"',
        '"author_profile_id"',
      ),
    );
    const result = validateTree(root);
    expect(result.structural.length).toBeGreaterThan(0);
  });
});
