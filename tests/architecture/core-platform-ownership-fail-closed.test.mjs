import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  analyzeSourceText,
  collectProjectAccess,
  groupAccessCounts,
} from "../../tools/architecture/core-platform/access-analyzer.mjs";
import { validateManifestAgainstRecords } from "../../tools/architecture/validate-core-platform-ownership.mjs";

const VALIDATOR = path.join(
  process.cwd(),
  "tools/architecture/validate-core-platform-ownership.mjs",
);
const ACCOUNT_EXPORT_PATH = "supabase/functions/user-export-data/index.ts";

function kinds(source) {
  return analyzeSourceText(source, "src/example.ts").map(
    (record) => `${record.kind}/${record.resource}/${record.access}`,
  );
}

describe("core platform analyzer fail-closed (onda 340B)", () => {
  it("resolves concatenated and templated static resource names", () => {
    expect(kinds(`db.from("po" + "sts").delete();`)).toEqual([
      "table/posts/write",
    ]);
    expect(kinds("db.from(`po${'sts'}`).delete();")).toEqual([
      "table/posts/write",
    ]);
    expect(kinds(`db["fr" + "om"]("posts")["del" + "ete"]();`)).toEqual([
      "table/posts/write",
    ]);
  });

  it("does not trust reassigned, shadowed or mutated bindings", () => {
    expect(
      kinds(`let t = "other"; t = "posts"; db.from(t).delete();`),
    ).toEqual(["dynamic-table/<dynamic>/write"]);
    expect(
      kinds(`const T = "posts"; function f(T) { db.from(T).delete(); }`),
    ).toEqual(["dynamic-table/<dynamic>/write"]);
    expect(
      kinds(`const T = { p: "posts" }; T.p = "other"; db.from(T.p).delete();`),
    ).toEqual(["dynamic-table/<dynamic>/write"]);
    expect(kinds(`const T = { p: "posts" }; db.from(T["p"]).delete();`)).toEqual(
      ["table/posts/write"],
    );
  });

  it("classifies split-chain mutation as write, not read", () => {
    expect(kinds(`const q = db.from("posts"); q.delete();`)).toEqual([
      "table/posts/write",
    ]);
    expect(
      kinds(`const q = db.from("posts").select("id"); await q.update({});`),
    ).toEqual(["table/posts/write"]);
    expect(kinds(`const q = db.from("posts"); await q.select("id");`)).toEqual([
      "table/posts/read",
    ]);
  });

  it("tracks legacy interaction via require and import-equals", () => {
    expect(kinds(`const x = require("@/core/interaction/services");`)).toEqual([
      "legacy-interaction-import/@/core/interaction/services/import",
    ]);
    expect(
      kinds(`import x = require("@/core/interaction/services");`),
    ).toEqual(["legacy-interaction-import/@/core/interaction/services/import"]);
    expect(kinds(`const feedService = postService; export { feedService };`)).toEqual(
      ["feed-service-alias/postService-as-feedService/export"],
    );
  });

  it("keeps Array.from out of database access", () => {
    expect(kinds(`const ids = Array.from(values);`)).toEqual([]);
  });
});

describe("core platform collect/validate fail-closed (onda 340B)", () => {
  let root;

  function write(relative, content) {
    const absolute = path.join(root, relative);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, content);
  }

  function manifest(overrides = {}) {
    return {
      schemaVersion: 1,
      sourceRoots: ["src"],
      controlledTables: [
        {
          name: "posts",
          status: "canonical",
          currentOwner: "src",
          targetOwner: "src",
          allowedReaders: [{ path: "src/reader.ts", maxCalls: 1 }],
          allowedWriters: [],
        },
      ],
      controlledRpcs: [],
      incrementalBaseline: [],
      ...overrides,
    };
  }

  const authority = {
    schemaVersion: 1,
    caller: ACCOUNT_EXPORT_PATH,
    role: "account-export",
    rationale: "fixture",
    controlledTableReaders: ["posts"],
  };

  function accountExportRecord() {
    return {
      kind: "table",
      resource: "posts",
      access: "read",
      file: ACCOUNT_EXPORT_PATH,
      count: 1,
      lines: [1],
      details: [],
    };
  }

  beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "onda340b-core-platform-"));
    write("src/reader.ts", `db.from("posts").select("id");\n`);
    write(ACCOUNT_EXPORT_PATH, `db.from("posts").select("id");\n`);
  });

  afterAll(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("scans spellings the old regex prefilter skipped", () => {
    write("src/element.ts", `db["from"]("posts").delete();\n`);
    write("src/optional.ts", `db.from?.("posts").delete();\n`);
    write("src/generic.ts", `db.rpc<Row>("posts_rpc", {});\n`);
    write("src/module.mts", `db.from("posts").delete();\n`);
    const grouped = groupAccessCounts(collectProjectAccess(root, ["src"]));
    const files = grouped.map((record) => record.file);
    expect(files).toContain("src/element.ts");
    expect(files).toContain("src/optional.ts");
    expect(files).toContain("src/generic.ts");
    expect(files).toContain("src/module.mts");
    for (const file of ["element.ts", "optional.ts", "generic.ts", "module.mts"]) {
      fs.rmSync(path.join(root, "src", file));
    }
  });

  it("throws instead of approving a missing or escaping source root", () => {
    expect(() => collectProjectAccess(root, ["src-inexistente"])).toThrow();
    expect(() => collectProjectAccess(root, ["../fora"])).toThrow();
    expect(() => collectProjectAccess(root, [])).toThrow();
  });

  it("throws on a symlinked source file instead of skipping it", () => {
    const target = path.join(root, "src/reader.ts");
    const link = path.join(root, "src/link.ts");
    fs.symlinkSync(target, link);
    try {
      expect(() => collectProjectAccess(root, ["src"])).toThrow(/symlink/);
    } finally {
      fs.rmSync(link);
    }
  });

  it("blocks dynamic RPC without a baseline entry", () => {
    const records = [
      accountExportRecord(),
      {
        kind: "dynamic-rpc",
        resource: "<dynamic>",
        access: "execute",
        file: "src/reader.ts",
        count: 1,
        lines: [1],
        details: ["functionName"],
      },
    ];
    const result = validateManifestAgainstRecords(
      manifest(),
      records,
      root,
      authority,
    );
    expect(result.violations.join("\n")).toContain("dynamic-rpc");
  });

  it("blocks baseline detail drift within the same call count", () => {
    const records = [
      accountExportRecord(),
      {
        kind: "dynamic-table",
        resource: "<dynamic>",
        access: "read",
        file: "src/reader.ts",
        count: 1,
        lines: [1],
        details: ["otherTable"],
      },
    ];
    const result = validateManifestAgainstRecords(
      manifest({
        incrementalBaseline: [
          {
            kind: "dynamic-table",
            resource: "<dynamic>",
            access: "read",
            path: "src/reader.ts",
            maxCalls: 1,
            details: ["tableName"],
          },
        ],
      }),
      records,
      root,
      authority,
    );
    expect(result.violations.join("\n")).toContain("detalhes dinamicos");
  });

  it("rejects manifest entries that override kind/resource/access", () => {
    const result = validateManifestAgainstRecords(
      manifest({
        controlledTables: [
          {
            name: "posts",
            status: "canonical",
            currentOwner: "src",
            targetOwner: "src",
            allowedReaders: [],
            allowedWriters: [
              { path: "src/reader.ts", maxCalls: 1, access: "read" },
            ],
          },
        ],
      }),
      [accountExportRecord()],
      root,
      authority,
    );
    expect(result.violations.join("\n")).toContain("chave nao permitida");
  });

  it("rejects unknown access kinds and an empty rule manifest", () => {
    const unknown = validateManifestAgainstRecords(
      manifest(),
      [
        accountExportRecord(),
        {
          kind: "dynamic-rpcs",
          resource: "<dynamic>",
          access: "execute",
          file: "src/reader.ts",
          count: 1,
          lines: [1],
          details: [],
        },
      ],
      root,
      authority,
    );
    expect(unknown.violations.join("\n")).toContain("desconhecido");

    const empty = validateManifestAgainstRecords(
      manifest({ controlledTables: [], controlledRpcs: [] }),
      [],
      root,
      { ...authority, controlledTableReaders: ["posts"] },
    );
    expect(empty.violations.join("\n")).toContain("sem regra");
  });

  it("CLI validates the --root tree from any cwd and rejects unknown flags", () => {
    write(
      "docs/architecture/core-platform-ownership.json",
      JSON.stringify(manifest()),
    );
    write(
      "docs/architecture/core-platform-account-export-authority.json",
      JSON.stringify(authority),
    );
    const ok = spawnSync(process.execPath, [VALIDATOR, `--root=${root}`], {
      cwd: os.tmpdir(),
      encoding: "utf8",
    });
    expect(ok.status, ok.stderr).toBe(0);

    const unknownFlag = spawnSync(
      process.execPath,
      [VALIDATOR, `--root=${root}`, "--accept-current-baselin"],
      { cwd: os.tmpdir(), encoding: "utf8" },
    );
    expect(unknownFlag.status).toBe(1);
    expect(unknownFlag.stderr).toContain("Argumento desconhecido");

    write("src/writer.ts", `db.from("posts").delete();\n`);
    try {
      const blocked = spawnSync(process.execPath, [VALIDATOR, `--root=${root}`], {
        cwd: os.tmpdir(),
        encoding: "utf8",
      });
      expect(blocked.status).toBe(1);
      expect(blocked.stderr).toContain("novo acesso nao autorizado");
    } finally {
      fs.rmSync(path.join(root, "src/writer.ts"));
    }
  });
});
