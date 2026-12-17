// Ignore e2e visível (onda 12 desenho / onda 14 QA): fonte única dos padrões
// condicionais de testIgnore do playwright.config.ts. Antes eles viviam só no
// config: spec ignorado nem aparecia como skipped no reporter — verde podia
// significar "não rodou". Agora config e tools/ci/e2e-skip-summary.mjs leem
// esta política; o summary lista os padrões ATIVOS e o porquê (nome da flag /
// kind do alvo, nunca valor de env nem ref de projeto).
import { getRemoteMutationTargetSafety } from "../supabase/remote-mutation-safety.mjs";

const MUTATING_PATTERNS = [
  /[\\/]admin-pricing\.spec\.ts$/,
  /[\\/]auth-business\.spec\.ts$/,
  /[\\/]business-recommendation-operational\.spec\.ts$/,
  /[\\/]communication-territorial-operational\.spec\.ts$/,
  /[\\/]community-access-gate\.spec\.ts$/,
  /[\\/]gastronomy-onboarding\.spec\.ts$/,
  /[\\/]gastronomy-operational\.spec\.ts$/,
  /[\\/]education[\\/].*\.spec\.ts$/,
];

/**
 * @param {Record<string, string | undefined>} [env]
 * @returns {{ id: string, pattern: RegExp, active: boolean, reason: string }[]}
 *   active=true => o padrão entra no testIgnore (specs fora da suíte).
 */
export function e2eIgnorePolicy(env = process.env) {
  const safety = getRemoteMutationTargetSafety(env.VITE_SUPABASE_URL);
  const businessLifecycle = env.E2E_BUSINESS_LIFECYCLE_AUTHENTICATED === "true";
  const educationLifecycle = env.E2E_EDUCATION_LIFECYCLE_AUTHENTICATED === "true";
  return [
    {
      id: "business-lifecycle-authenticated",
      pattern: /[\\/]business-lifecycle-authenticated\.spec\.ts$/,
      active: !businessLifecycle,
      reason: businessLifecycle
        ? "E2E_BUSINESS_LIFECYCLE_AUTHENTICATED=true"
        : "E2E_BUSINESS_LIFECYCLE_AUTHENTICATED ausente/!=true",
    },
    {
      id: "education-lifecycle-authenticated",
      pattern: /[\\/]education-lifecycle-authenticated\.spec\.ts$/,
      active: !educationLifecycle,
      reason: educationLifecycle
        ? "E2E_EDUCATION_LIFECYCLE_AUTHENTICATED=true"
        : "E2E_EDUCATION_LIFECYCLE_AUTHENTICATED ausente/!=true",
    },
    ...MUTATING_PATTERNS.map((pattern) => ({
      id: `mutating:${pattern.source}`,
      pattern,
      active: !safety.safe,
      // Só o kind (local|remote-isolated|production|unproven): o reason da
      // safety pode conter ref de projeto e nunca vai para log/summary.
      reason: safety.safe
        ? `alvo de mutação seguro (kind=${safety.kind})`
        : `alvo de mutação não provado seguro (kind=${safety.kind})`,
    })),
  ];
}

/** Padrões ativos prontos para o testIgnore do Playwright. */
export function activeE2eIgnorePatterns(env = process.env) {
  return e2eIgnorePolicy(env)
    .filter((entry) => entry.active)
    .map((entry) => entry.pattern);
}
