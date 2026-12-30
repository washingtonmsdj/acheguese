import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Gate de literais frágeis em guards textuais.
 *
 * Guard que afirma literal de chamada quebra quando o formatador reflui a
 * fonte: positivo vira vermelho falso (stale-formatting) e negativo vira
 * proibição ineficaz com guard verde (negative-bypass). O scanner em
 * tools/architecture classifica os sítios; o script validate:guard-literals
 * reprova as duas categorias acionáveis (teto zero) e segura o ratchet por
 * contagem dos literais frágeis restantes (baseline só diminui e folga
 * reprova: estoque abaixo do teto exige baixar o baseline no mesmo PR).
 *
 * Sujeito fatiado (`source.slice(a, b)`, inline ou via variável) é avaliado
 * sobre o trecho, com âncoras indexOf resolvidas na fonte; sujeito
 * transformado (propriedade, split, replace) nunca mapeia para o arquivo
 * inteiro. Sem isso, negative-hit tinha 7 falsos positivos e não podia
 * virar gate; com isso e com a pilha reconciliada (guards2 →
 * guards-regression → negative-hit-residual → auth-bypass-residual →
 * contract-specs-stale → account-contract → scanner-gate →
 * scanner-slice-contract-merge), negative-hit mede zero e entrou no
 * --fail-on com teto zero, igual às outras acionáveis.
 *
 * Argumento resolvível (constante, variável de loop/forEach sobre array
 * de literais, concatenação, template com constantes) expande para os
 * literais reais: o padrão banned-list em loop não escapa mais do
 * ratchet nem da detecção de bypass. Escopo inexistente/vazio, categoria
 * desconhecida no --fail-on e chave desconhecida no baseline reprovam
 * com exit 1 — gate que não escaneou nada não é verde.
 *
 * Ligar no CI é hunk de workflow, que só o dono aplica: passo
 * `npm run validate:guard-literals` no job de arquitetura do Heavy (ou no
 * SSOT), depois do npm ci. Sem esse passo o gate é local/manual — este
 * guard trava a fiação do script, não finge que o CI já chama.
 */
const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
  scripts: Record<string, string>;
};
const baseline = JSON.parse(
  readFileSync("tools/architecture/guard-literals-baseline.json", "utf8"),
) as Record<string, unknown>;
const tool = readFileSync(
  "tools/architecture/validate-guard-literals.mjs",
  "utf8",
);

describe("guard literals gate", () => {
  it("script reprova as categorias acionáveis com teto zero", () => {
    const script = pkg.scripts["validate:guard-literals"];
    expect(script).toBeDefined();
    expect(script).toContain("validate-guard-literals.mjs");
    expect(script).toContain("stale-formatting");
    expect(script).toContain("negative-bypass");
    expect(script).toContain("negative-hit");
    // source-missing mede zero nesta pilha: guard quebrado (fonte
    // mapeada inexistente) é acionável, não triagem — teto zero.
    expect(script).toContain("source-missing");
    expect(script).toContain("guard-literals-baseline.json");
    expect(existsSync("tools/architecture/validate-guard-literals.mjs")).toBe(
      true,
    );
  });

  it("baseline é ratchet por contagem, sem teto para categoria acionável", () => {
    for (const key of [
      "fragileHigh",
      "fragileMedium",
      "fragilePassing",
      "unmappedFragile",
    ]) {
      expect(Number.isInteger(baseline[key])).toBe(true);
      expect(baseline[key] as number).toBeGreaterThanOrEqual(0);
    }
    // Acionáveis não ganham teto no baseline: zero sempre, via --fail-on.
    expect(baseline).not.toHaveProperty("staleFormatting");
    expect(baseline).not.toHaveProperty("negativeBypass");
    expect(baseline).not.toHaveProperty("negativeHit");
  });

  it("sujeito fatiado é avaliado no trecho, transformado não mapeia", () => {
    expect(tool).toContain("evalSliceChain");
    expect(tool).toContain("anchor-missing");
    expect(tool).toContain("subject-transformed");
    expect(tool).toContain("subject-slice-unresolved");
    // negative-hit ligado no --fail-on (teto zero), fora do baseline.
    expect(pkg.scripts["validate:guard-literals"]).toContain("negative-hit");
  });

  it("helper local de trecho avalia no bloco, desconhecido não mapeia", () => {
    expect(tool).toContain("collectSliceHelpers");
    expect(tool).toContain("resolveHelperCall");
    expect(tool).toContain("helperSlice");
    expect(tool).toContain("unresolvedHelper");
    // Delegação só vale para helper de trecho conhecido: `read` que
    // delega para readFileSync não vira trecho nem esconde a fonte.
    expect(tool).toContain("Delegação só é helper de trecho");
  });

  it("fonte via constante de caminho mapeia, encadeada não", () => {
    expect(tool).toContain("collectPathConstants");
    expect(tool).toContain("resolvePathExpr");
    expect(tool).toContain("readFileSync");
    // Leitura encadeada (.split) é transformada: não mapeia p/ arquivo todo.
    expect(tool).toContain("Encadeado");
  });

  it("declaracao dinamica faz sombra sobre fonte anterior do mesmo nome", () => {
    // Nome reutilizado (loop/outro it) com leitura dinamica nao herda a
    // fonte da declaracao anterior: sem a sombra, guard verde virava
    // stale-real-or-mapping falso contra o arquivo errado.
    expect(tool).toContain("shadowAssignment");
    expect(tool).toContain("faz sombra");
  });

  it("escopo cobre contract specs fora das pastas originais", () => {
    for (const dir of ["tests/ui", "tests/release"]) {
      expect(tool).toContain(`"${dir}"`);
    }
    expect(tool).toContain('contractDirs: ["src"]');
    expect(tool).toContain("--contract-dirs");
    expect(tool).toMatch(/CONTRACT_FILE = \/contract\/i/);
    expect(tool).toMatch(/\\\.\(\?:test\|spec\)\\\.\(\?:tsx\?\|mts\|cts\|jsx\?\|mjs\|cjs\)\$/);
  });

  it("ferramenta sai 2 em fail-on e em baseline excedido", () => {
    expect(tool).toContain("--fail-on");
    expect(tool).toContain("--baseline");
    expect(tool).toContain("baseline excedido");
    expect(tool).toMatch(
      /return\s+failed\.length\s*\|\|\s*exceeded\.length\s*\|\|\s*slack\.length\s*\?\s*2\s*:\s*0/,
    );
  });

  it("folga no baseline reprova igual a excesso", () => {
    // Ratchet que só reprova actual > teto não se aperta sozinho: tema
    // que apaga frágeis deixaria folga e o estoque poderia regredir até
    // o teto antigo sem reprovar. Folga exige baixar o baseline no
    // mesmo PR que melhorou.
    expect(tool).toMatch(/actual\s*<\s*ceiling/);
    expect(tool).toContain("baseline com folga");
    expect(tool).toMatch(/slack\.push\(/);
  });

  it("expansão de argumento e fail-closed de escopo estão no scanner", () => {
    expect(tool).toContain("resolveArgLiterals");
    expect(tool).toContain("collectLoopBindings");
    expect(tool).toContain("parseContainChain");
    expect(tool).toContain("categoria desconhecida em --fail-on");
    expect(tool).toContain("diretório de escopo inexistente");
    expect(tool).toContain("chave desconhecida");
  });
});

// Fixtures executam o scanner de verdade. O código do guard fixture é
// montado por fragmentos para o próprio scanner não extrair as asserções
// de dentro das strings deste arquivo ao escanear o repo.
const EXP = "exp" + "ect";
const TC = "toCon" + "tain";
const validatorPath = resolve(
  "tools/architecture/validate-guard-literals.mjs",
);

function runGate(
  files: Record<string, string>,
  extraArgs: string[] = [],
): { status: number | null; stdout: string; stderr: string } {
  const dir = mkdtempSync(join(tmpdir(), "guard-literals-"));
  try {
    for (const [rel, content] of Object.entries(files)) {
      const full = join(dir, rel);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, content);
    }
    const result = spawnSync(
      process.execPath,
      [
        validatorPath,
        "--root",
        dir,
        "--dirs",
        "tests/architecture",
        "--contract-dirs",
        "src",
        "--fail-on",
        "stale-formatting,negative-bypass,negative-hit,source-missing",
        ...extraArgs.map((a) => a.replace("{root}", dir)),
      ],
      { encoding: "utf8" },
    );
    return {
      status: result.status,
      stdout: result.stdout ?? "",
      stderr: result.stderr ?? "",
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const readSourceLine =
  'const source = readFileSync("src/foo.ts", "utf8");\n';
const spacedCall = 'export const x = foo( "bar" );\n';

describe("guard literals scanner (fixture)", () => {
  it("banned-list em loop não escapa do negative-bypass", () => {
    const guard =
      readSourceLine +
      "for (const banned of ['foo(\"bar\"']) { " +
      EXP +
      "(source).not." +
      TC +
      "(banned); }\n";
    const hit = runGate({
      "src/foo.ts": spacedCall,
      "tests/architecture/g.test.ts": guard,
    });
    expect(hit.status).toBe(2);
    expect(hit.stdout).toContain("negative-bypass");
    const clean = runGate({
      "src/foo.ts": "export const y = 1;\n",
      "tests/architecture/g.test.ts": guard,
    });
    expect(clean.status).toBe(0);
  });

  it("constante e concatenação resolvem para stale-formatting", () => {
    const byConst = runGate({
      "src/foo.ts": spacedCall,
      "tests/architecture/g.test.ts":
        readSourceLine +
        "const NEEDLE = 'foo(\"bar\"';\n" +
        EXP +
        "(source)." +
        TC +
        "(NEEDLE);\n",
    });
    expect(byConst.status).toBe(2);
    expect(byConst.stdout).toContain("stale-formatting");
    const byConcat = runGate({
      "src/foo.ts": spacedCall,
      "tests/architecture/g.test.ts":
        readSourceLine +
        EXP +
        "(source)." +
        TC +
        "('foo(' + '\"bar\"');\n",
    });
    expect(byConcat.status).toBe(2);
    expect(byConcat.stdout).toContain("stale-formatting");
  });

  it("soft, comentário na cadeia e .spec.mts escaneiam", () => {
    const result = runGate({
      "src/foo.ts": 'export const x = foo("bar");\n',
      "tests/architecture/g.spec.mts":
        readSourceLine +
        EXP +
        ".soft(source) /* c */ .not /* c */ ." +
        TC +
        "('foo(\"bar\"');\n",
    });
    expect(result.status).toBe(2);
    expect(result.stdout).toContain("negative-hit");
  });

  it("escopo inexistente/vazio, typo e baseline escondido reprovam", () => {
    const base = {
      "src/foo.ts": "export const y = 1;\n",
      "tests/architecture/g.test.ts":
        readSourceLine + EXP + "(source)." + TC + "('export');\n",
    };
    const typo = runGate(base, ["--fail-on", "negative-bypas"]);
    expect(typo.status).toBe(1);
    expect(typo.stderr).toContain("categoria desconhecida");
    const missingDir = runGate(base, ["--dirs", "tests/inexistente"]);
    expect(missingDir.status).toBe(1);
    expect(missingDir.stderr).toContain("escopo inexistente");
    const empty = runGate({
      "src/foo.ts": "export const y = 1;\n",
      "tests/architecture/keep.txt": "x\n",
    });
    expect(empty.status).toBe(1);
    expect(empty.stderr).toContain("escopo vazio");
    const hiddenCeiling = runGate(
      {
        ...base,
        "baseline.json": JSON.stringify({
          fragileHigh: 0,
          fragileMedium: 0,
          fragilePassing: 0,
          unmappedFragile: 0,
          negativeBypass: 5,
        }),
      },
      ["--baseline", "{root}/baseline.json"],
    );
    expect(hiddenCeiling.status).toBe(1);
    expect(hiddenCeiling.stderr).toContain("chave desconhecida");
  });
});
