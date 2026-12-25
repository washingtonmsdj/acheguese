import { act, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TurnstileWidget } from "@/shared/components/security/TurnstileWidget";
import { useAuthTurnstile } from "@/app/components/auth/useAuthTurnstile";

type RenderOptions = {
  callback?: (token: string) => void;
  "error-callback"?: () => void;
  "expired-callback"?: () => void;
};

function installTurnstile() {
  const reset = vi.fn();
  const remove = vi.fn();
  let options: RenderOptions | null = null;
  const renderWidget = vi.fn((_el: HTMLElement, opts: RenderOptions) => {
    options = opts;
    return "widget-1";
  });
  window.turnstile = { render: renderWidget, reset, remove };
  return { reset, remove, renderWidget, options: () => options };
}

afterEach(() => {
  delete window.turnstile;
  vi.restoreAllMocks();
});

describe("Turnstile token consumido re-desafia (onda 291A)", () => {
  it("reset() do hook limpa o token E emite sinal novo p/ o widget", () => {
    const { result } = renderHook(() => useAuthTurnstile());
    act(() => result.current.setToken("token-usado"));
    const before = result.current.resetSignal;
    act(() => result.current.reset());
    expect(result.current.token).toBeNull();
    expect(result.current.resetSignal).toBe(before + 1);
  });

  it("sinal novo chama turnstile.reset(widgetId) — sem isso o widget resolvido nunca emite token novo e o submit fica bloqueado", async () => {
    const fake = installTurnstile();
    const onVerify = vi.fn();
    const { rerender } = render(
      <TurnstileWidget siteKey="key" onVerify={onVerify} resetSignal={0} />,
    );
    await act(async () => {});
    expect(fake.renderWidget).toHaveBeenCalledTimes(1);
    act(() => fake.options()?.callback?.("token-1"));
    expect(onVerify).toHaveBeenCalledWith("token-1");
    expect(fake.reset).not.toHaveBeenCalled();

    rerender(
      <TurnstileWidget siteKey="key" onVerify={onVerify} resetSignal={1} />,
    );
    expect(fake.reset).toHaveBeenCalledTimes(1);
    expect(fake.reset).toHaveBeenCalledWith("widget-1");
  });

  it("erro do widget não vira loop de reset: sinal pós-erro é consumido sem re-desafiar", async () => {
    const fake = installTurnstile();
    const onError = vi.fn();
    const { rerender } = render(
      <TurnstileWidget
        siteKey="key"
        onVerify={vi.fn()}
        onError={onError}
        resetSignal={0}
      />,
    );
    await act(async () => {});
    act(() => fake.options()?.["error-callback"]?.());
    expect(onError).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toBeTruthy();

    // onError nas telas chama turnstile.reset() -> sinal sobe; o widget
    // indisponível não pode responder resetando (loop erro->reset->erro).
    rerender(
      <TurnstileWidget
        siteKey="key"
        onVerify={vi.fn()}
        onError={onError}
        resetSignal={1}
      />,
    );
    expect(fake.reset).not.toHaveBeenCalled();
  });
});
