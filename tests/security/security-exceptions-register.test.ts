import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const securityDir = join(
  repoRoot,
  "docs/09-reference/governance/security",
);

function readJson(name: string) {
  return JSON.parse(readFileSync(join(securityDir, name), "utf8"));
}

interface RegisterException {
  id: string;
  status: string;
  validUntil: string;
}

function parseRegister(): RegisterException[] {
  const markdown = readFileSync(join(securityDir, "EXCEPTIONS.md"), "utf8");
  const sections = markdown.split(/^## (EXC-\d{4}-\d{2}-\d{2}-[A-Z0-9-]+)$/m);
  const exceptions: RegisterException[] = [];
  for (let index = 1; index < sections.length; index += 2) {
    const body = sections[index + 1] ?? "";
    const status = body.match(/^Status: (\S+)/m)?.[1] ?? "";
    const validUntil = body.match(/^Valida ate: (\d{4}-\d{2}-\d{2})/m)?.[1] ?? "";
    exceptions.push({ id: sections[index], status, validUntil });
  }
  return exceptions;
}

// Excecoes abertas ja vencidas em 2026-12-14, congeladas como ratchet:
// renovar exige revalidacao remota (Advisor/preflight) e decisao do dono,
// nunca edicao silenciosa de data. Qualquer expiracao nova, mudanca de data
// ou excecao vencida fora desta lista reprova. Remover um id daqui exige
// Status: fechada ou Valida ate futura com evidencia registrada.
const KNOWN_EXPIRED_OPEN_EXCEPTIONS: Record<string, string> = {
  "EXC-2026-07-15-POSTGREST-SECURITY-DEFINER-COMMANDS": "2026-10-15",
  "EXC-2026-08-11-AUTH-HIBP-FREE-PLAN": "2026-09-10",
  "EXC-2026-08-11-POSTGIS-PUBLIC-SURFACE": "2026-09-10",
  "EXC-2026-08-12-POLL-CREATE-AUTH-SECURITY-DEFINER": "2026-09-11",
  "EXC-2026-08-12-POLL-GET-ANON-SECURITY-DEFINER": "2026-09-11",
  "EXC-2026-08-12-POLL-GET-AUTH-SECURITY-DEFINER": "2026-09-11",
  "EXC-2026-08-12-POLL-VOTE-AUTH-SECURITY-DEFINER": "2026-09-11",
};

describe("security exceptions register (PostGIS/PostgREST)", () => {
  const register = parseRegister();
  const byId = new Map(register.map((entry) => [entry.id, entry]));
  const residuals = readJson("SUPABASE_ADVISOR_RESIDUALS.json");
  const governance = readJson("FREE_RELEASE_GOVERNANCE.json");
  const pollMappings = readJson("POLL_RPC_ADVISOR_MAPPINGS.json");
  const today = new Date().toISOString().slice(0, 10);

  it("toda excecao aberta vencida esta no ratchet congelado, sem data alterada", () => {
    const expiredOpen = register
      .filter((entry) => entry.status === "aberta" && entry.validUntil < today)
      .map((entry) => entry.id)
      .sort();
    expect(expiredOpen).toEqual(
      Object.keys(KNOWN_EXPIRED_OPEN_EXCEPTIONS).sort(),
    );
    for (const [id, validUntil] of Object.entries(
      KNOWN_EXPIRED_OPEN_EXCEPTIONS,
    )) {
      expect(byId.get(id)?.validUntil, id).toBe(validUntil);
    }
  });

  it("todo residual do Advisor aponta para excecao aberta do registro", () => {
    for (const residual of residuals.residuals) {
      const exception = byId.get(residual.exceptionId);
      expect(exception, residual.cacheKey).toBeDefined();
      expect(exception?.status, residual.cacheKey).toBe("aberta");
    }
  });

  it("cache keys sao unicas e contagens batem com o snapshot declarado", () => {
    const keys = residuals.residuals.map(
      (residual: { cacheKey: string }) => residual.cacheKey,
    );
    expect(new Set(keys).size).toBe(keys.length);
    const anon = keys.filter((key: string) => key.startsWith("anon_")).length;
    const authenticated = keys.filter((key: string) =>
      key.startsWith("authenticated_"),
    ).length;
    expect(anon).toBe(
      residuals.snapshotEvidence.observedAnonymousSecurityDefinerCount,
    );
    expect(authenticated).toBe(
      residuals.snapshotEvidence
        .observedAuthenticatedSecurityDefinerCountCurrent,
    );
  });

  it("governance JSON e registro concordam em status e validade", () => {
    for (const exception of governance.exceptions) {
      const entry = byId.get(exception.id);
      expect(entry, exception.id).toBeDefined();
      expect(entry?.validUntil, exception.id).toBe(exception.validUntil);
      expect(entry?.status, exception.id).toBe(
        exception.status === "OPEN" ? "aberta" : "fechada",
      );
    }
  });

  it("validade dos mappings de Poll concorda com as excecoes Poll", () => {
    const pollExpiries = register
      .filter((entry) => entry.id.includes("-POLL-"))
      .map((entry) => entry.validUntil);
    expect(pollExpiries.length).toBeGreaterThan(0);
    for (const validUntil of pollExpiries) {
      expect(validUntil).toBe(pollMappings.validUntil);
    }
  });
});
