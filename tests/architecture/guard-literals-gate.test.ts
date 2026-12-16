import { existsSync, readFileSync } from "node:fs";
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
    expect(tool).toMatch(/\\\.\(\?:test\|spec\)\\\.\(\?:tsx\?\|mjs\)\$/);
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
});
