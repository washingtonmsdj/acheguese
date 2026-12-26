import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

// Porta do Turnstile (login/cadastro/recuperação/confirmação): script que
// falhava virava caixa vazia eterna — a tela mandava "conclua a verificação"
// sem verificação nenhuma para concluir, sem retry, e a rejeição ficava em
// cache para todas as telas seguintes. Sem timeout, script pendurado idem.
const WIDGET = "src/shared/components/security/TurnstileWidget.tsx";
const GATE = "src/app/components/auth/AuthTurnstileGate.tsx";
const HOOK = "src/app/components/auth/useAuthTurnstile.ts";

describe("porta do Turnstile: indisponível declarado, fail-closed", () => {
  it("falha de carga não fica em cache e script quebrado sai do DOM", () => {
    const widget = read(WIDGET);
    expect(widget).toContain("scriptPromise = null;");
    expect(widget).toContain("script.remove();");
    expect(widget).not.toContain(".catch(() => onError?.())");
  });

  it("script pendurado vira indisponível por timeout, não caixa eterna", () => {
    const widget = read(WIDGET);
    expect(widget).toContain("TURNSTILE_LOAD_TIMEOUT_MS = 15_000");
    expect(widget).toContain("window.setTimeout(fail, TURNSTILE_LOAD_TIMEOUT_MS)");
  });

  it("indisponível é declarado com retry real a 44px", () => {
    const widget = read(WIDGET);
    expect(widget).toContain('setStatus("unavailable")');
    expect(widget).toContain('role="alert"');
    expect(widget).toContain("Não conseguimos carregar a verificação de segurança");
    expect(widget).toContain("Nada foi");
    expect(widget).toContain("Se você abriu o link dentro de outro aplicativo");
    expect(widget).toContain("Tentar carregar a verificação novamente");
    expect(widget).toContain("inline-flex min-h-11 items-center");
    expect(widget).toContain('aria-describedby="turnstile-unavailable-hint"');
    expect(widget).toContain("setAttempt((value) => value + 1)");
  });

  it("carregando é anunciado sem presumir conclusão", () => {
    const widget = read(WIDGET);
    expect(widget).toContain('role="status"');
    expect(widget).toContain('aria-live="polite"');
    expect(widget).toContain("não presuma que ela já foi");
    expect(widget).toContain('aria-busy={status === "loading"}');
  });

  it("callbacks são os da renderização atual, não do fechamento velho", () => {
    const widget = read(WIDGET);
    expect(widget).toContain("callbacksRef.current = { onVerify, onExpire, onError }");
    expect(widget).toContain("callbacksRef.current.onVerify(token)");
    expect(widget).toContain("callbacksRef.current.onExpire?.()");
    expect(widget).toContain("callbacksRef.current.onError?.()");
    expect(widget).not.toContain("callback: (token) => onVerify(token)");
  });

  it("submit segue fail-closed sem token e gate sem texto miúdo", () => {
    const hook = read(HOOK);
    expect(hook).toContain("isReady: !enabled || Boolean(token)");
    const gate = read(GATE);
    expect(gate).toContain('className="text-xs text-territory-muted"');
    expect(gate).not.toContain("text-[0.7rem]");
  });
});
