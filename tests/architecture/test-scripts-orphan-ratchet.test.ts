import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Ratchet de scripts de teste órfãos (nunca chamados pelo CI).
 *
 * Medição na main 2a8c041: 49 scripts `test*`, 12 alcançáveis a partir dos
 * workflows (direto ou transitivo via `npm run`), 37 órfãos classificados;
 * depois somaram test:coverage (#724), test:certify:modules (#725) e
 * test:impact* (triagem local), todos manuais declarados: teto atual 41
 * abaixo. Órfão não é sinônimo de inútil: subconjunto Vitest tem os arquivos
 * cobertos pela suíte geral `test` (Heavy manual + diagnóstico), subconjunto
 * E2E é seleção manual e watch/ui/report são ferramentas de dev. O problema
 * que este guard trava é o órfão *novo e silencioso* — script criado sem
 * entrar no CI e sem classificação consciente — e o script quebrado que
 * aponta para arquivo inexistente (era o caso de `test:classifieds:ssot`).
 *
 * O teto é exato (igualdade, não `<=`): folga reprova igual a excesso.
 * Melhorar exige tirar a linha da lista E baixar o teto no mesmo PR que
 * melhorou — senão o próximo órfão classificado volta ao número antigo sem
 * tocar no teto e o ratchet não se aperta sozinho. Piorar (órfão novo)
 * reprova até ser classificado e o teto subir declarado no mesmo PR.
 */
const ORPHAN_CEILING = 41; // 37 originais + coverage/certify (#724/#725) + test:impact* (manual-dev, declarados)

/**
 * Motivos fechados de classificação. Categoria nova é decisão consciente:
 * entra aqui, no tipo e no comentário da lista — typo em motivo reprova.
 */
const ORPHAN_REASONS = [
  "manual-dev",
  "aggregator-local",
  "authenticated-manual",
  "vitest-subset",
  "e2e-subset",
] as const;

type OrphanReason = (typeof ORPHAN_REASONS)[number];

const CLASSIFIED_ORPHANS: Record<string, OrphanReason> = {
  // Ferramentas manuais de dev, nunca gate.
  "test:watch": "manual-dev",
  "test:maps:watch": "manual-dev",
  "test:e2e:ui": "manual-dev",
  "test:e2e:report": "manual-dev",
  // Cobertura/certificação manuais de fechamento (#724/#725), fora do CI de PR.
  "test:coverage": "manual-dev",
  "test:certify:modules": "manual-dev",
  "test:impact": "manual-dev",
  "test:impact:run": "manual-dev",
  // Agregadores locais de fechamento, fora do CI de PR por desenho (#696).
  "test:all": "aggregator-local",
  "test:e2e": "aggregator-local",
  "test:smoke": "aggregator-local",
  // Lifecycle autenticado manual, exige env/credencial própria.
  "test:e2e:education-lifecycle-authenticated": "authenticated-manual",
  // Subconjuntos Vitest: arquivos rodam na suíte geral `test`.
  "test:free-release-governance": "vitest-subset",
  "test:education:inep-import": "vitest-subset",
  "test:community-interest:security": "vitest-subset",
  "test:poll:authority": "vitest-subset",
  "test:salvador:reconciliation": "vitest-subset",
  "test:classifieds:ssot": "vitest-subset",
  "test:realtime:ssot": "vitest-subset",
  "test:messaging:ssot": "vitest-subset",
  "test:reviews:ssot": "vitest-subset",
  "test:entities:private-data": "vitest-subset",
  "test:moderation:ssot": "vitest-subset",
  "test:trust:ssot": "vitest-subset",
  "test:regression": "vitest-subset",
  "test:maps": "vitest-subset",
  // Subconjuntos E2E: seleção manual; o CI roda só test:e2e:mvp (2 specs).
  "test:e2e:community-territorial": "e2e-subset",
  "test:e2e:community-feed-resilience": "e2e-subset",
  "test:e2e:community-feed-moderation": "e2e-subset",
  "test:e2e:home": "e2e-subset",
  "test:e2e:communication-territorial": "e2e-subset",
  "test:e2e:mobility-operational": "e2e-subset",
  "test:e2e:mobile-core-layout": "e2e-subset",
  "test:e2e:mobile-auth-dashboards": "e2e-subset",
  "test:e2e:mobile": "e2e-subset",
  "test:e2e:operations": "e2e-subset",
  "test:e2e:community-opportunities": "e2e-subset",
  "test:e2e:phase-core": "e2e-subset",
  "test:e2e:seo": "e2e-subset",
  "test:e2e:network": "e2e-subset",
  "test:e2e:tourist-points": "e2e-subset",
};

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
  scripts: Record<string, string>;
};
const scripts = pkg.scripts;
const testScripts = Object.keys(scripts).filter(
  (name) => name === "test" || name.startsWith("test:"),
);

function npmRunRefs(body: string): string[] {
  return [...body.matchAll(/npm\s+run\s+([A-Za-z0-9:_-]+)/g)].map((m) => m[1]);
}

function ciReachableScripts(): Set<string> {
  const reachable = new Set<string>();
  for (const file of readdirSync(".github/workflows")) {
    if (!/\.ya?ml$/.test(file)) continue;
    const text = readFileSync(`.github/workflows/${file}`, "utf8");
    for (const ref of npmRunRefs(text)) reachable.add(ref);
  }
  const queue = [...reachable];
  while (queue.length > 0) {
    const current = queue.pop() as string;
    if (!(current in scripts)) continue;
    for (const ref of npmRunRefs(scripts[current])) {
      if (!reachable.has(ref)) {
        reachable.add(ref);
        queue.push(ref);
      }
    }
  }
  return reachable;
}

/**
 * Caminhos explícitos de um script, token inteiro.
 *
 * Não extrair por regex de substring: `ReportReasonDialog.spec.tsxx`
 * casava como `ReportReasonDialog.spec.tsx` (o `x` extra ficava fora do
 * match) e o guard de existência aprovava um caminho que não existe.
 * Token inteiro faz extensão malformada reprovar como arquivo ausente.
 */
function explicitScriptPaths(body: string): string[] {
  return body
    .split(/\s+/)
    .map((token) => token.replace(/^["']+|["';,]+$/g, ""))
    .filter((token) => /^(?:tests|src|tools)\//.test(token));
}

function globMatchesExistingFile(pattern: string): boolean {
  const slash = pattern.lastIndexOf("/");
  const dir = pattern.slice(0, slash);
  const leaf = pattern.slice(slash + 1);
  if (!existsSync(dir)) return false;
  const leafRegex = new RegExp(
    `^${leaf
      .split("*")
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*")}$`,
  );
  return readdirSync(dir).some((entry) => leafRegex.test(entry));
}

function brokenScriptPaths(
  body: string,
  exists: (path: string) => boolean = existsSync,
): string[] {
  return explicitScriptPaths(body).filter((path) =>
    path.includes("*") ? !globMatchesExistingFile(path) : !exists(path),
  );
}

describe("test scripts orphan ratchet", () => {
  it("every test script is CI-reachable or classified as orphan", () => {
    const reachable = ciReachableScripts();
    const unclassified = testScripts.filter(
      (name) => !reachable.has(name) && !(name in CLASSIFIED_ORPHANS),
    );
    expect(
      unclassified,
      `script de teste novo fora do CI: ligue no workflow ou classifique em CLASSIFIED_ORPHANS`,
    ).toEqual([]);
  });

  it("classified orphan list has no stale entries and matches the exact ceiling", () => {
    const reachable = ciReachableScripts();
    for (const name of Object.keys(CLASSIFIED_ORPHANS)) {
      expect(scripts[name], `órfão classificado inexistente: ${name}`).toBeDefined();
      expect(
        reachable.has(name),
        `${name} entrou no CI: tire da lista de órfãos e baixe ORPHAN_CEILING no mesmo PR`,
      ).toBe(false);
    }
    // Igualdade nos dois sentidos: excesso é órfão novo sem teto declarado;
    // folga é melhoria sem apertar o ratchet (o próximo órfão voltaria de
    // graça). Quem muda a lista muda o teto no mesmo PR, declarado.
    expect(
      Object.keys(CLASSIFIED_ORPHANS).length,
      "ORPHAN_CEILING é exato: ajuste o teto no mesmo PR que muda a lista",
    ).toBe(ORPHAN_CEILING);
  });

  it("every classified orphan uses a closed-set reason", () => {
    const invalid = Object.entries(CLASSIFIED_ORPHANS)
      .filter(
        ([, reason]) =>
          !(ORPHAN_REASONS as readonly string[]).includes(reason),
      )
      .map(([name, reason]) => `${name} -> ${reason}`);
    expect(
      invalid,
      `motivo fora do enum fechado (${ORPHAN_REASONS.join(", ")}): corrija o typo ou declare a categoria nova em ORPHAN_REASONS`,
    ).toEqual([]);
  });

  it("every explicit test file path in a test script exists", () => {
    const broken: string[] = [];
    for (const name of testScripts) {
      for (const file of brokenScriptPaths(scripts[name])) {
        broken.push(`${name} -> ${file}`);
      }
    }
    expect(broken, "script de teste aponta para arquivo inexistente").toEqual(
      [],
    );
  });

  it("existence guard does not truncate malformed extensions", () => {
    const existing = new Set([
      "src/shared/components/moderation/ReportReasonDialog.spec.tsx",
    ]);
    const exists = (path: string) => existing.has(path);
    // Regressão: `.tsxx` não pode ser lido como o `.tsx` existente.
    expect(
      brokenScriptPaths(
        "vitest --run src/shared/components/moderation/ReportReasonDialog.spec.tsxx",
        exists,
      ),
    ).toEqual([
      "src/shared/components/moderation/ReportReasonDialog.spec.tsxx",
    ]);
    expect(
      brokenScriptPaths(
        "vitest --run src/shared/components/moderation/ReportReasonDialog.spec.tsx",
        exists,
      ),
    ).toEqual([]);
    // Glob explícito precisa casar pelo menos um arquivo real.
    expect(brokenScriptPaths("vitest --run tests/ssot-*.test.ts")).toEqual(
      [],
    );
    expect(
      brokenScriptPaths("vitest --run tests/nao-existe-*.test.ts"),
    ).toEqual(["tests/nao-existe-*.test.ts"]);
  });
});
