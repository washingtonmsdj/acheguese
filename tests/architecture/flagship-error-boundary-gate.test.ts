import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

// Porta de erro (ErrorBoundary canônico dos shells + Bootstrap): a captura
// de telemetria é fire-and-forget com falha engolida, mas a tela afirmava
// "Nossa equipe foi notificada" — falso sucesso; fallback sem anúncio para
// leitor de tela, sem foco e alvos abaixo de 44px.
const BOUNDARY = "src/shared/components/errors/ErrorBoundary.tsx";
const BOOTSTRAP = "src/app/components/BootstrapErrorBoundary.tsx";
const SENTRY_CLIENT = "src/shared/config/sentryClient.ts";

describe("porta de erro: fail-closed declarado", () => {
  it("captura é fire-and-forget, então a tela não afirma notificação", () => {
    const client = read(SENTRY_CLIENT);
    expect(client).toContain(".catch(() => undefined)");
    const boundary = read(BOUNDARY);
    expect(boundary).not.toContain("Nossa equipe foi notificada");
    expect(boundary).toContain("Não presuma que ele");
    expect(boundary).toContain("já foi registrado");
    expect(boundary).toContain("relate pelo canal de contato");
  });

  it("fallback é anunciado e recebe foco", () => {
    const boundary = read(BOUNDARY);
    expect(boundary).toContain('role="alert"');
    expect(boundary).toContain('aria-live="assertive"');
    expect(boundary).toContain('aria-describedby="error-boundary-hint"');
    expect(boundary).toContain('id="error-boundary-hint"');
    expect(boundary).toContain("this.headingRef?.focus()");
    expect(boundary).toContain("tabIndex={-1}");
  });

  it("ícones decorativos e alvos a 44px", () => {
    const boundary = read(BOUNDARY);
    expect(boundary).toContain(
      '<AlertTriangle className="h-10 w-10 text-destructive" aria-hidden="true" />',
    );
    expect(boundary).toContain(
      '<RefreshCw className="w-4 h-4" aria-hidden="true" />',
    );
    expect(boundary).toContain(
      '<Home className="w-4 h-4" aria-hidden="true" />',
    );
    expect(boundary).toContain('className="min-h-12 flex-1 gap-2 rounded-full"');
    expect(boundary).toContain("flex min-h-11 cursor-pointer items-center");
    expect(boundary).toContain("focus-visible:ring-2");
  });

  it("bootstrap declara tela não carregada sem presumir sessão/dados", () => {
    const bootstrap = read(BOOTSTRAP);
    expect(bootstrap).toContain("A tela não foi carregada");
    expect(bootstrap).toContain("Não presuma que sua sessão ou seus dados");
    expect(bootstrap).toContain('id="bootstrap-error-hint"');
    expect(bootstrap).toContain('aria-describedby="bootstrap-error-hint"');
    expect(bootstrap).toContain('role="alert"');
  });

  it("bootstrap: recarregar a 44px com foco visível", () => {
    const bootstrap = read(BOOTSTRAP);
    expect(bootstrap).toContain("inline-flex min-h-11 items-center");
    expect(bootstrap).toContain("focus-visible:ring-2");
    expect(bootstrap).toContain("window.location.reload()");
    expect(bootstrap).not.toContain("px-4 py-2");
  });

  it("saídas reais preservadas: tentar de novo e início seguro", () => {
    const boundary = read(BOUNDARY);
    expect(boundary).toContain("Tentar novamente");
    expect(boundary).toContain("Ir para início");
    expect(boundary).toContain('navigateToSafeRedirect("/", { context: "error-boundary-home" })');
    expect(boundary).toContain("this.props.onReset?.()");
  });
});
