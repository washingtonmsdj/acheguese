import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const register = readFileSync(
  join(repoRoot, "docs/09-reference/governance/security/EXCEPTIONS.md"),
  "utf8",
);

function expiredOpenExceptions(markdown: string, today: string): string[] {
  return markdown
    .split(/^## /m)
    .flatMap((section) => {
      const id = section.match(/^(EXC-\d{4}-\d{2}-\d{2}-[A-Z0-9-]+)/)?.[1];
      const status = section.match(/^Status: (.+)$/m)?.[1]?.trim();
      const validUntil = section.match(/^Valida ate: (\d{4}-\d{2}-\d{2})$/m)?.[1];
      return id && status === "aberta" && validUntil && validUntil < today
        ? [id]
        : [];
    })
    .sort();
}

function renewalAuditIds(markdown: string): string[] {
  const start = markdown.indexOf("## Auditoria De Renovacao");
  expect(start).toBeGreaterThanOrEqual(0);
  const rest = markdown.slice(start);
  const next = rest.indexOf("\n## ", 1);
  const section = next < 0 ? rest : rest.slice(0, next);
  return [...section.matchAll(/^\| (EXC-\d{4}-\d{2}-\d{2}-[A-Z0-9-]+) \|/gm)]
    .map((match) => match[1])
    .sort();
}

describe("governance exceptions expiry register", () => {
  it("lists every expired open exception in the renewal audit, and only those", () => {
    const today = new Date().toISOString().slice(0, 10);
    expect(renewalAuditIds(register)).toEqual(
      expiredOpenExceptions(register, today),
    );
  });

  it("does not present the audit as a renewal or a plan decision", () => {
    expect(register).toContain("Nenhuma data foi prorrogada");
    expect(register).toContain("o plano\nSupabase nao foi decidido");
    expect(register).toContain("VENCIDA_AGUARDANDO_DECISAO");
  });
});
