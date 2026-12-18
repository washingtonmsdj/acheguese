import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// Onda 287B: validate-reverse-layer-imports (gate da fase 1) aprovava sem
// varrer nada (src/ ausente/vazio ou camada faltando num checkout parcial
// -> 0 violacoes -> exit 0) e as excecoes runtime permitidas nunca
// expiravam: import removido mantinha a excecao stale guardando vaga para
// reintroduzi-lo depois. O validador resolve a partir do cwd, entao o
// teste roda o script real em fixtures tmp.

const VALIDATOR = resolve(
  process.cwd(),
  "tools/architecture/validate-reverse-layer-imports.mjs",
);

const tempDirs: string[] = [];

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "reverse-layer-fail-closed-"));
  tempDirs.push(root);
  for (const [relative, content] of Object.entries(files)) {
    const absolute = join(root, relative);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, content);
  }
  return root;
}

function runValidator(cwd: string, args: string[] = []) {
  const result = spawnSync(process.execPath, [VALIDATOR, ...args], {
    cwd,
    encoding: "utf8",
    timeout: 30_000,
  });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

// Fixture completa e limpa: as 5 camadas presentes e as 3 excecoes
// permitidas em uso runtime real.
const CLEAN_COMPLETE = {
  "src/app/config/launchScope.ts": "export const scope = true;\n",
  "src/app/config/modules.ts": "export const modules = [];\n",
  "src/core/service.ts":
    'import { scope } from "@/app/config/launchScope";\nimport { modules } from "@/app/config/modules";\nexport const core = [scope, modules];\n',
  "src/modules/feature/service.ts":
    'import { scope } from "@/app/config/launchScope";\nexport const feature = scope;\n',
  "src/shared/util.ts": "export const util = 1;\n",
  "src/integrations/client.ts": "export const client = 1;\n",
};

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("validate-reverse-layer-imports fail-closed", () => {
  it("reprova sem src/ em vez de aprovar varredura vazia", () => {
    const { status, output } = runValidator(fixture({}));
    expect(status).not.toBe(0);
    expect(output).toContain("src/ nao encontrado");
  });

  it("reprova com src/ sem nenhum arquivo de codigo", () => {
    const { status, output } = runValidator(
      fixture({ "src/README.md": "# vazio\n" }),
    );
    expect(status).not.toBe(0);
    expect(output).toContain("varredura vazia nao aprova");
  });

  it("reprova checkout parcial com camada faltando, nomeando a camada", () => {
    const { status, output } = runValidator(
      fixture({ "src/shared/util.ts": "export const util = 1;\n" }),
    );
    expect(status).not.toBe(0);
    expect(output).toContain("src/core sem arquivos de codigo");
    expect(output).toContain("src/modules sem arquivos de codigo");
  });

  it("aprova fixture completa limpa e reporta arquivos varridos", () => {
    const { status, output } = runValidator(fixture(CLEAN_COMPLETE));
    expect(status).toBe(0);
    expect(output).toContain("6 arquivos varridos");
  });

  it("reprova excecao stale sem uso runtime (nao guarda vaga)", () => {
    const { status, output } = runValidator(
      fixture({
        ...CLEAN_COMPLETE,
        "src/modules/feature/service.ts": "export const feature = true;\n",
      }),
    );
    expect(status).not.toBe(0);
    expect(output).toContain("stale");
    expect(output).toContain("modules -> app via @/app/config/launchScope");
  });

  it("continua reprovando import reverso real em fixture completa", () => {
    const { status, output } = runValidator(
      fixture({
        ...CLEAN_COMPLETE,
        "src/shared/util.ts": 'import { core } from "@/core/service";\nexport const util = core;\n',
      }),
    );
    expect(status).not.toBe(0);
    expect(output).toContain("shared -> core via @/core/service");
  });

  it("--json reprova e expoe scanErrors/filesScanned", () => {
    const { status, output } = runValidator(fixture({}), ["--json"]);
    expect(status).not.toBe(0);
    const parsed = JSON.parse(output) as {
      filesScanned: number;
      scanErrors: string[];
    };
    expect(parsed.filesScanned).toBe(0);
    expect(parsed.scanErrors.join(" ")).toContain("src/ nao encontrado");
  });
});
