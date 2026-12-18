import { describe, expect, it } from "vitest";
// @ts-expect-error modulo .mjs sem tipos
import { CHECKS, scanContent, scanFile, shouldScan } from "../../tools/security/validate-security.mjs";

const check = (id: string) => CHECKS.find((c: { id: string }) => c.id === id);
const hits = (id: string, path: string, content: string) =>
  scanContent(path, content, check(id)).length;

describe("validate-security scan (onda 349B)", () => {
  it("CORS wildcard em qualquer grafia", () => {
    const evasions = [
      `headers.set("Access-Control-Allow-Origin", "*")`,
      `res.setHeader('access-control-allow-origin', '*')`,
      `h["Access-Control-Allow-Origin"] = "*"`,
      "({[`Access-Control-Allow-Origin`]: `*`})",
      `({"access-control-allow-origin": "*"})`,
      `Access-Control-Allow-Origin: *`,
    ];
    for (const e of evasions) expect(hits("cors-wildcard", "tools/x.ts", e), e).toBe(1);
    expect(hits("cors-wildcard", "tools/x.ts", `'Access-Control-Allow-Origin': allowedOrigin`)).toBe(0);
  });

  it("segredos: JWT qualquer alg, PEM com corpo, api-key com backtick", () => {
    // Fixtures falsas montadas em runtime: literal com formato de segredo
    // no repo reprova o Gitleaks do security-scan (2 leaks no PR).
    const fakeJwt = ["eyJhbGciOiJFUzI1NiJ9", "eyJzdWIiOiIxMjM0NTY3ODkwIn0", "assinatura123456"].join(".");
    const pemHeader = ["-----BEGIN", "PRIVATE KEY-----"].join(" ");
    const fakeApiKey = ["abcd1234", "abcd1234", "abcd1234"].join("");
    expect(hits("hardcoded-secrets", "src/x.ts", `const t='${fakeJwt}';`)).toBe(1);
    expect(hits("hardcoded-secrets", "src/x.ts", `${pemHeader}\n` + "A".repeat(64))).toBe(1);
    // construcao de PEM (send-push) nao e chave
    expect(hits("hardcoded-secrets", "supabase/functions/send-push/index.ts", `.replace(/${pemHeader}/, '')`)).toBe(0);
    expect(hits("hardcoded-secrets", "src/x.ts", "apiKey: `" + fakeApiKey + "`")).toBe(1);
  });

  it("VITE service role: bracket, destructuring e optional chain", () => {
    for (const e of [
      `import.meta.env["VITE_SUPABASE_SERVICE_ROLE_KEY"]`,
      `const { VITE_SUPABASE_SERVICE_ROLE_KEY } = import.meta.env`,
      `import.meta.env?.VITE_SUPABASE_SERVICE_ROLE_KEY`,
    ]) expect(hits("vite-service-role", "src/x.ts", e), e).toBe(1);
  });

  it("exclude ancorado: substring nao exclui", () => {
    const secret = "apiKey: `" + ["abcd1234", "abcd1234", "abcd1234"].join("") + "`";
    expect(hits("hardcoded-secrets", "tools/evil.md.ts", secret)).toBe(1);
    expect(hits("hardcoded-secrets", "tools/x/docs/evil.ts", secret)).toBe(1);
    expect(hits("hardcoded-secrets", "docs/guia.md", secret)).toBe(0);
    expect(hits("hardcoded-secrets", ".env.example", secret)).toBe(0);
  });

  it("scan cobre src inteiro, .github, .env.* e extensoes novas", () => {
    for (const p of ["src/modules/x.ts", ".github/workflows/ci.yml", ".env.local", ".env.production", "tools/x.mts", "public/x.jsx", "index.html"])
      expect(shouldScan(p), p).toBe(true);
    expect(shouldScan("docs/guia.md")).toBe(false);
  });

  it("arquivo ilegivel e CRITICO, nao limpo (fail-closed)", () => {
    const issues = scanFile("tools/nao-existe-349b.ts", check("hardcoded-secrets"));
    expect(issues).toHaveLength(1);
    expect(issues[0].severity).toBe("CRITICO");
  });
});
