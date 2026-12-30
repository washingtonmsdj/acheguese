import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// Onda 288B: validate-workflow-local-references aprovava falso-verde sem
// varrer nada — .github/workflows vazio (checkout parcial/dir renomeado)
// ou workflows sem nenhuma referencia coletavel (mudanca de formato que
// zera os regex) saiam com "valid: 0 workflows, 0 refs" e exit 0, e um
// package.json sem `scripts` esvaziava a conferencia de `npm run`. O
// validador resolve a partir do cwd, entao o teste roda o script real
// em fixtures tmp.

const VALIDATOR = resolve(
  process.cwd(),
  "tools/architecture/validate-workflow-local-references.mjs",
);

const tempDirs: string[] = [];

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "workflow-refs-fail-closed-"));
  tempDirs.push(root);
  for (const [relative, content] of Object.entries(files)) {
    const absolute = join(root, relative);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, content);
  }
  return root;
}

function runValidator(cwd: string) {
  // Raiz derivada do script (anti cwd-spoof); fixture entra por arg.
  const result = spawnSync(process.execPath, [VALIDATOR, cwd], {
    cwd,
    encoding: "utf8",
    timeout: 30_000,
  });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

const WORKFLOW_WITH_REFS = [
  "name: ci",
  "on: push",
  "jobs:",
  "  check:",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - uses: actions/checkout@v4",
  "      - run: node tools/architecture/validate-workflow-local-references.mjs",
  "      - run: npm run validate:workflow:references",
  "",
].join("\n");

const CLEAN = {
  ".github/workflows/ci.yml": WORKFLOW_WITH_REFS,
  "tools/architecture/validate-workflow-local-references.mjs": "// fixture\n",
  "package.json": JSON.stringify({
    scripts: {
      "validate:workflow:references":
        "node tools/architecture/validate-workflow-local-references.mjs",
    },
  }),
};

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("validate-workflow-local-references fail-closed", () => {
  it("aprova fixture completa com referencias reais", () => {
    const { status, output } = runValidator(fixture(CLEAN));
    expect(output).toContain("1 workflows, 1 file refs");
    expect(status).toBe(0);
  });

  it("reprova .github/workflows vazio em vez de aprovar varredura vazia", () => {
    const root = fixture({
      "package.json": CLEAN["package.json"],
    });
    mkdirSync(join(root, ".github", "workflows"), { recursive: true });
    const { status, output } = runValidator(root);
    expect(output).toContain("no workflows found");
    expect(status).toBe(1);
  });

  it("reprova workflows sem nenhuma referencia coletavel", () => {
    const { status, output } = runValidator(
      fixture({
        ".github/workflows/ci.yml": [
          "name: ci",
          "on: push",
          "jobs:",
          "  check:",
          "    runs-on: ubuntu-latest",
          "    steps:",
          "      - uses: actions/checkout@v4",
          "",
        ].join("\n"),
        "package.json": CLEAN["package.json"],
      }),
    );
    expect(output).toContain("no local file, local action, or npm script references");
    expect(status).toBe(1);
  });

  it("reprova package.json sem objeto scripts nao-vazio", () => {
    for (const packageJson of [
      JSON.stringify({ name: "x" }),
      JSON.stringify({ scripts: {} }),
      JSON.stringify({ scripts: [] }),
    ]) {
      const { status, output } = runValidator(
        fixture({ ...CLEAN, "package.json": packageJson }),
      );
      expect(output).toContain("non-empty scripts object");
      expect(status).toBe(1);
    }
  });

  it("continua reprovando referencia local inexistente", () => {
    const { status, output } = runValidator(
      fixture({
        ...CLEAN,
        ".github/workflows/ci.yml": WORKFLOW_WITH_REFS.replace(
          "validate-workflow-local-references.mjs",
          "validate-removed.mjs",
        ),
      }),
    );
    expect(output).toContain("local file reference does not exist");
    expect(status).toBe(1);
  });
});
