import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();

describe("production dependency audit gate", () => {
  it("blocks Vercel production builds on moderate+ production dependency vulnerabilities", () => {
    const source = readFileSync(
      join(ROOT, "tools/release/run-vercel-production-build.mjs"),
      "utf8",
    );

    expect(source).toContain(
      '["npm", ["audit", "--omit=dev", "--audit-level=moderate"]]',
    );
  });

  it("retries only transient npm audit provider failures without weakening the gate", () => {
    const source = readFileSync(
      join(ROOT, "tools/release/run-vercel-production-build.mjs"),
      "utf8",
    );

    expect(source).toContain("const AUDIT_MAX_ATTEMPTS = 3");
    expect(source).toContain("TRANSIENT_AUDIT_PATTERNS");
    expect(source).toContain("isAuditStep(command, args)");
    expect(source).toContain("attempt === AUDIT_MAX_ATTEMPTS");
    expect(source).not.toContain("--audit=false");
    expect(source).not.toContain("audit-level=low");
    expect(source).not.toMatch(/npm audit[^\n]*\|\|\s*true/);
  });


  it("does not keep a simulated deploy script that can report success without deploying", () => {
    expect(
      existsSync(join(ROOT, "tools/release/deploy-security-updates.sh")),
    ).toBe(false);
  });

  it("keeps known production dependency blockers on patched versions", () => {
    const packageJson = JSON.parse(
      readFileSync(join(ROOT, "package.json"), "utf8"),
    );
    const packageLock = JSON.parse(
      readFileSync(join(ROOT, "package-lock.json"), "utf8"),
    );

    expect(packageJson.dependencies?.["maplibre-gl"]).toBe("6.4.1");
    expect(
      packageLock.packages?.["node_modules/maplibre-gl"]?.version,
    ).toBe("6.4.1");

    // O override é a autoridade da versão corrigida: toda cópia no
    // lockfile (raiz ou aninhada) precisa ser exatamente ele. Pin de
    // cópia aninhada antiga (6.1.4) ficou stale quando o override
    // 6.1.6 hoistou a única cópia — e era mais fraco que o override.
    const selectorParserOverride =
      packageJson.overrides?.["postcss-selector-parser"];
    expect(selectorParserOverride).toBe("6.1.6");
    const selectorParserCopies = Object.entries(packageLock.packages ?? {})
      .filter(([packagePath]) =>
        packagePath.endsWith("node_modules/postcss-selector-parser"),
      )
      .map(([, entry]) => entry.version);
    expect(selectorParserCopies.length).toBeGreaterThan(0);
    expect(new Set(selectorParserCopies)).toEqual(
      new Set([selectorParserOverride]),
    );
  });

  it("keeps the full-tree high/critical gate while reporting production moderate+ separately", () => {
    const workflow = readFileSync(
      join(ROOT, ".github/workflows/security-scan.yml"),
      "utf8",
    );

    expect(workflow).toContain(
      "npm audit --omit=dev --audit-level=moderate",
    );
    expect(workflow).toContain("npm audit --audit-level=high");
    // O workflow evoluiu de dois steps de audit para captura crua +
    // validador de residuais governados; travar a cadeia inteira,
    // incluindo o resumo que reprova se qualquer gate falhar.
    expect(workflow).toContain(
      "Run npm audit (production moderate+ gate)",
    );
    expect(workflow).toContain(
      "Capture npm audit (full tree high and critical)",
    );
    expect(workflow).toContain(
      "node tools/security/validate-npm-audit-residuals.mjs npm-audit-full.json",
    );
    expect(workflow).toContain("npm audit (production moderate+)");
    expect(workflow).toContain("npm audit (full tree residual-aware gate)");
    expect(workflow).toContain("NPM_FULL_RESIDUAL_OUTCOME");
  });
});
