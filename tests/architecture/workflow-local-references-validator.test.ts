import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const VALIDATOR = join(
  process.cwd(),
  "tools/architecture/validate-workflow-local-references.mjs",
);

const roots: string[] = [];

function makeRoot(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "acheguese-workflow-refs-"));
  roots.push(root);
  const all: Record<string, string> = {
    "package.json": JSON.stringify({ scripts: { build: "vite build" } }),
    ...files,
  };
  for (const [name, content] of Object.entries(all)) {
    const filePath = join(root, name);
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, content);
  }
  return root;
}

function workflow(body: string): Record<string, string> {
  return { ".github/workflows/ci.yml": body };
}

function runValidator(
  root: string,
  cwd: string = root,
): { status: number; output: string } {
  try {
    const output = execFileSync("node", [VALIDATOR, root], {
      cwd,
      encoding: "utf8",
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
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("validate-workflow-local-references", () => {
  it("aceita workflow valido com refs existentes", () => {
    const root = makeRoot({
      ...workflow(
        [
          "jobs:",
          "  ci:",
          "    steps:",
          "      - run: node tools/ok.mjs && npm run build",
          "      - uses: ./.github/actions/setup",
          "",
        ].join("\n"),
      ),
      "tools/ok.mjs": "export {};\n",
      ".github/actions/setup/action.yml": "runs:\n  using: composite\n",
    });
    const result = runValidator(root);
    expect(result.status, result.output).toBe(0);
    expect(result.output).toContain("1 workflows");
  });

  it("nao usa process.cwd() como raiz (decoy valido no cwd nao mascara fixture morta)", () => {
    const decoy = makeRoot({
      ...workflow("jobs:\n  ci:\n    steps:\n      - run: npm run build\n"),
    });
    const root = makeRoot({
      ...workflow(
        "jobs:\n  ci:\n    steps:\n      - run: node tools/dead.mjs\n",
      ),
    });
    const result = runValidator(root, decoy);
    expect(result.status, result.output).not.toBe(0);
    expect(result.output).toContain("tools/dead.mjs");
  });

  it("reprova diretorio de workflows vazio (0 workflows nao e verde)", () => {
    const root = makeRoot({});
    mkdirSync(join(root, ".github/workflows"), { recursive: true });
    const result = runValidator(root);
    expect(result.status, result.output).not.toBe(0);
    expect(result.output).toMatch(/no workflows/i);
  });

  it("reprova workflow symlink em vez de ignorar", () => {
    const root = makeRoot({
      "outside.yml": "jobs:\n  ci:\n    steps:\n      - run: npm run build\n",
    });
    mkdirSync(join(root, ".github/workflows"), { recursive: true });
    symlinkSync(
      join(root, "outside.yml"),
      join(root, ".github/workflows/linked.yml"),
    );
    const result = runValidator(root);
    expect(result.status, result.output).not.toBe(0);
    expect(result.output).toMatch(/symlink/i);
  });

  it("reprova refs mortas .github/** e extensoes .py/.yml/.html", () => {
    const root = makeRoot({
      ...workflow(
        [
          "on:",
          "  push:",
          "    paths:",
          '      - ".github/workflows/ghost.yml"',
          "jobs:",
          "  ci:",
          "    steps:",
          "      - run: python tools/dead.py",
          "      - run: cat supabase/templates/dead.html",
          "",
        ].join("\n"),
      ),
    });
    const result = runValidator(root);
    expect(result.status, result.output).not.toBe(0);
    expect(result.output).toContain(".github/workflows/ghost.yml");
    expect(result.output).toContain("tools/dead.py");
    expect(result.output).toContain("supabase/templates/dead.html");
  });

  it("reprova npm run com aspas, multilinha e flag antes do run", () => {
    const root = makeRoot({
      ...workflow(
        [
          "jobs:",
          "  ci:",
          "    steps:",
          '      - run: npm run "ghost:quoted"',
          "      - run: |",
          "          npm run \\",
          "            ghost:multiline",
          "      - run: npm --silent run ghost:flagged",
          "",
        ].join("\n"),
      ),
    });
    const result = runValidator(root);
    expect(result.status, result.output).not.toBe(0);
    expect(result.output).toContain("ghost:quoted");
    expect(result.output).toContain("ghost:multiline");
    expect(result.output).toContain("ghost:flagged");
  });

  it("reprova action local sem action.yml/action.yaml (dir vazio ou arquivo)", () => {
    const root = makeRoot({
      ...workflow(
        [
          "jobs:",
          "  ci:",
          "    steps:",
          "      - uses: ./.github/actions/empty",
          "      - uses: ./tools/not-an-action",
          "",
        ].join("\n"),
      ),
      "tools/not-an-action": "not a directory\n",
    });
    mkdirSync(join(root, ".github/actions/empty"), { recursive: true });
    const result = runValidator(root);
    expect(result.status, result.output).not.toBe(0);
    expect(result.output).toContain(".github/actions/empty");
    expect(result.output).toContain("tools/not-an-action");
  });

  it("reprova caminho que escapa da raiz mesmo se o alvo existe fora", () => {
    const outside = makeRoot({ "secret.json": "{}\n" });
    const root = makeRoot({
      ...workflow(
        [
          "jobs:",
          "  ci:",
          "    steps:",
          `      - run: cat tools/../../${outside.split("/").pop()}/secret.json`,
          "      - run: node ../tools/dead.mjs",
          "",
        ].join("\n"),
      ),
    });
    const result = runValidator(root);
    expect(result.status, result.output).not.toBe(0);
    expect(result.output).toMatch(/escapes/i);
    expect(result.output).toContain("../tools/dead.mjs");
  });

  it("ignora ref morta em linha de comentario (sem falso positivo)", () => {
    const root = makeRoot({
      ...workflow(
        [
          "# legado removido: node tools/dead.mjs && npm run ghost:script",
          "jobs:",
          "  ci:",
          "    steps:",
          "      # - run: python tools/dead.py",
          "      - run: npm run build",
          "",
        ].join("\n"),
      ),
    });
    const result = runValidator(root);
    expect(result.status, result.output).toBe(0);
  });
});

function makeRoot312(workflowBody: string, extra: Record<string, string> = {}) {
  return makeRoot({
    ".github/workflows/a.yml": `jobs:\n  a:\n    steps:\n      - ${workflowBody}`,
    ...extra,
  });
}

function runValidator312(root: string): { status: number; output: string } {
  return runValidator(root);
}

describe("validate-workflow-local-references (onda 312B)", () => {
  it("aprova workflow com referencias existentes", () => {
    const root = makeRoot312("run: npm run build\n", {
      "tools/ok.mjs": "export {};\n",
    });
    const { status, output } = runValidator312(root);
    expect(status).toBe(0);
    expect(output).toContain("1 workflows");
  });

  it.each([
    ["run-script", "run: npm run-script nao-existe\n"],
    ["flag global", "run: npm --silent run nao-existe\n"],
    ["--prefix", "run: npm --prefix . run nao-existe\n"],
    ["--if-present", "run: npm run --if-present nao-existe\n"],
    ["continuacao", "run: |\n          npm run \\\n            nao-existe\n"],
    ["pipe colado", "run: node tools/nao-existe.mjs|tee log.txt\n"],
    ["extensao yaml", "run: node tools/nao-existe.yaml\n"],
    ["raiz .github", "run: node .github/scripts/nao-existe.mjs\n"],
    ["docs md", "run: cat docs/nao-existe.md\n"],
    ["caixa alta", "run: node tools/NAO-EXISTE.MJS\n"],
    ["hashFiles literal", "key: ${{ hashFiles('nao-existe.json') }}\n"],
    ["cache-dependency-path", "cache-dependency-path: nao-existe-lock.json\n"],
    ["fuga da raiz", "run: node tools/../../nao-existe.json\n"],
  ])("reprova referencia quebrada: %s", (_name, body) => {
    const { status, output } = runValidator312(makeRoot312(body));
    expect(status).toBe(1);
    expect(output.toLowerCase()).toContain("nao-existe");
  });

  it("reprova zero workflows em vez de aprovar vazio", () => {
    const root = makeRoot312("run: npm run build\n");
    rmSync(join(root, ".github/workflows/a.yml"));
    const { status, output } = runValidator312(root);
    expect(status).toBe(1);
    expect(output).toContain("no workflows found");
  });

  it("reprova workflow symlink quebrado em vez de ignora-lo", () => {
    const root = makeRoot312("run: npm run build\n");
    symlinkSync(
      join(root, "alvo-ausente.yml"),
      join(root, ".github/workflows/link.yml"),
    );
    const { status, output } = runValidator312(root);
    expect(status).toBe(1);
    expect(output).toContain("link.yml");
  });

  it("reprova local action sem action.yml", () => {
    const root = makeRoot312("uses: ./.github/actions/fantasma\n");
    mkdirSync(join(root, ".github/actions/fantasma"), { recursive: true });
    const { status, output } = runValidator312(root);
    expect(status).toBe(1);
    expect(output).toContain("no action.yml/action.yaml");
  });

  it("varre composite action local como workflow", () => {
    const root = makeRoot312("uses: ./.github/actions/x\n", {
      ".github/actions/x/action.yml":
        "runs:\n  using: composite\n  steps:\n    - run: npm run nao-existe\n      shell: bash\n",
    });
    const { status, output } = runValidator312(root);
    expect(status).toBe(1);
    expect(output).toContain(".github/actions/x/action.yml");
    expect(output).toContain("nao-existe");
  });

  it("reprova package.json sem scripts objeto de strings", () => {
    const root = makeRoot312("run: npm run build\n", {
      "package.json": JSON.stringify({ scripts: "build" }),
    });
    const { status, output } = runValidator312(root);
    expect(status).toBe(1);
    expect(output).toContain("non-empty scripts object of strings");
  });
});
