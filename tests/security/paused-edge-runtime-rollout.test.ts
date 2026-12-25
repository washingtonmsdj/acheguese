import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(resolve(ROOT, path), "utf8");

describe("paused Edge runtime rollout", () => {
  it("keeps Billing checkout fail-closed on both UI and Edge runtime", () => {
    const launchScope = read("src/app/config/launchScope.ts");
    const productionEnv = read(".env.production");
    const checkout = read(
      "supabase/functions/billing-create-checkout/index.ts",
    );

    // Billing surface now resolves through the lifecycle registry, where
    // the module is paused and any non-active status fails closed.
    expect(launchScope).toContain('billing: isProductModuleEnabled("billing")');
    const productModules = read("src/shared/config/productModuleRegistry.ts");
    const lifecycle = read("src/shared/config/lifecycleRegistry.ts");
    expect(productModules).toContain('billing: { status: "paused" }');
    expect(lifecycle).toContain('if (config.status !== "active") return false;');
    expect(productionEnv).toMatch(
      /^BILLING_CHECKOUT_ROLLOUT_ENABLED=false$/m,
    );
    expect(checkout).toContain(
      "Deno.env.get('BILLING_CHECKOUT_ROLLOUT_ENABLED')",
    );
    expect(checkout).toContain("if (!BILLING_CHECKOUT_ROLLOUT_ENABLED)");
    expect(checkout).toContain(
      "Billing checkout is temporarily unavailable",
    );

    const gate = checkout.indexOf("if (!BILLING_CHECKOUT_ROLLOUT_ENABLED)");
    const stripeMutation = checkout.indexOf("stripe.checkout.sessions.create");
    expect(gate).toBeGreaterThanOrEqual(0);
    expect(stripeMutation).toBeGreaterThan(gate);
  });

  it("keeps Virtual Try-On fail-closed on the Edge runtime", () => {
    const productionEnv = read(".env.production");
    const tryOn = read("supabase/functions/tryon-generate/index.ts");

    // No client feature-flag registry exists anymore: the Edge rollout gate
    // is the single fail-closed source for Virtual Try-On.
    expect(productionEnv).not.toMatch(/^VITE_FEATURE_AI_VIRTUAL_TRYON=/m);
    expect(productionEnv).toMatch(/^TRYON_ROLLOUT_ENABLED=false$/m);
    expect(tryOn).toContain('Deno.env.get("TRYON_ROLLOUT_ENABLED")');
    expect(tryOn).toContain("if (!TRYON_ROLLOUT_ENABLED)");
    expect(tryOn).toContain(
      "Virtual Try-On is temporarily unavailable",
    );

    // The provider helper is defined before the handler; the gate must
    // precede its invocation inside Deno.serve.
    const handler = tryOn.indexOf("Deno.serve(");
    const gate = tryOn.indexOf("if (!TRYON_ROLLOUT_ENABLED)", handler);
    const providerCall = tryOn.indexOf("await callReplicateTryOn(", handler);
    expect(handler).toBeGreaterThanOrEqual(0);
    expect(gate).toBeGreaterThan(handler);
    expect(providerCall).toBeGreaterThan(gate);
  });
});
