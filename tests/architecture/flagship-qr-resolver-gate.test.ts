import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

// Porta do QR (/q/:token): resolveToken convertia qualquer erro de
// leitura (rede/RLS) em "QR Code não encontrado" e a página carimbava
// "QR Code Inválido" sem retry; espera sem anúncio e spinner sem
// reduced-motion; resposta velha de token trocado podia redirecionar.
const PAGE = "src/core/qr/pages/QrResolverPage.tsx";
const SERVICE = "src/core/qr/QrCodeService.ts";

describe("porta do QR: fail-closed declarado", () => {
  it("erro de leitura não vira não-encontrado no contrato", () => {
    const service = read(SERVICE);
    expect(service).toContain(
      'export type QrResolveErrorKind = "not_found" | "inactive" | "unavailable";',
    );
    expect(service).toContain(".maybeSingle()");
    expect(service).toContain("errorKind: 'not_found'");
    expect(service).toContain("errorKind: 'unavailable'");
    expect(service).toContain("if (result.errorKind === 'unavailable')");
    expect(service).not.toContain(
      "getFriendlyErrorMessage(error, 'QR Code não encontrado')",
    );
  });

  it("só literal provado declara ativo/inativo", () => {
    const service = read(SERVICE);
    expect(service).toContain("if (qrCode.is_active === false)");
    expect(service).toContain("errorKind: 'inactive'");
    expect(service).toContain("if (qrCode.is_active !== true)");
    expect(service).toContain("if (!destinationUrl?.trim())");
  });

  it("indisponível declara sem presumir inválido, com retry real", () => {
    const page = read(PAGE);
    expect(page).toContain("Ainda não conseguimos verificar este QR Code");
    expect(page).toContain("Isso não quer dizer que ele é inválido");
    expect(page).toContain("kind: result.errorKind ?? \"unavailable\"");
    expect(page).toContain("setAttempt((value) => value + 1)");
    expect(page).toContain("busy: retrying");
    expect(page).toContain("Tentar verificar de novo");
    expect(page).toContain("Verificando novamente…");
  });

  it("inválido/bloqueado só com fato provado, sem retry inútil", () => {
    const page = read(PAGE);
    expect(page).toContain('kind: "blocked"');
    expect(page).toContain("Destino bloqueado por segurança");
    expect(page).toContain("QR Code inválido");
    expect(page).toContain(": home");
    expect(page).toMatch(/<NoticePage\s+alert/);
  });

  it("resposta velha não redireciona e scan não bloqueia destino provado", () => {
    const page = read(PAGE);
    expect(page).toContain("let cancelled = false;");
    expect(page).toContain("if (cancelled) return;");
    expect(page).toContain("cancelled = true;");
    expect(page).toContain("Registrar scan não bloqueia o redirect");
  });

  it("espera anunciada, marca decorativa e saídas de 48px", () => {
    const page = read(PAGE);
    const notice = read("src/shared/components/states/NoticePage.tsx");
    expect(page).toContain("<NoticeLoading");
    expect(notice).toContain('role="status"');
    expect(notice).toContain('aria-busy="true"');
    expect(notice).toContain("motion-reduce:animate-none");
    expect(notice).toContain("min-h-12");
    expect(notice).toContain("disabled={action.busy}");
    expect(notice).toContain('role={alert ? "alert" : undefined}');
  });
});
