// Baseline de skips e2e por job (onda 18 CI): fonte unica (SSOT) do teto
// e das identidades de skip toleradas em cada summary de workflow.
// Antes: so o gate publico reprovava skip (--fail-on-skip) e todo o resto
// era "report-only" anonimo — skip novo entrava sem ninguem precisar
// decidir. Agora cada invocacao nomeia o job (--baseline <id>) e o estado
// e explicito:
//   mode "gate"       teto 0, qualquer skip reprova (ssot-public).
//   mode "unmeasured" baseline ainda nao medida em run real autorizado:
//                     reporta, imprime BASELINE_UNMEASURED + candidato
//                     JSON (arquivo/titulo, nunca motivo nem valor de
//                     env) e NAO reprova. Medir = copiar o candidato de
//                     uma run verde conhecida para ca, com data/fonte,
//                     mudando para "ratchet" no mesmo PR da medicao.
//   mode "ratchet"    skip cuja identidade (arquivo::titulo) nao esta em
//                     allowedSkipped reprova; contagem acima de
//                     maxSkipped reprova (duplicata do mesmo titulo nao
//                     passa escondida); identidade permitida ausente so
//                     avisa (stale) para baixar o teto — corrigir skip
//                     nunca pode deixar o CI vermelho.
// Teto so desce. Subir teto ou adicionar identidade exige decisao
// registrada no PR (motivo + dono), nunca edicao silenciosa.

const unmeasured = (workflow, step) => ({
  workflow,
  step,
  mode: "unmeasured",
  maxSkipped: null,
  allowedSkipped: null,
  measuredAt: null,
  source: null,
});

export const E2E_SKIP_BASELINES = Object.freeze({
  "ssot-public": {
    workflow: "ssot-tests.yml",
    step: "public_e2e",
    mode: "gate",
    maxSkipped: 0,
    allowedSkipped: [],
    measuredAt: null,
    source: "gate --fail-on-skip das ondas 15-17, sem mudanca de semantica",
  },
  "ssot-account": unmeasured("ssot-tests.yml", "authenticated_e2e (account)"),
  "ssot-business": unmeasured("ssot-tests.yml", "authenticated_e2e (business)"),
  "ssot-messaging": unmeasured("ssot-tests.yml", "messaging_e2e"),
  "heavy-mvp": unmeasured("certify-heavy.yml", "mvp_e2e"),
  "heavy-account": unmeasured("certify-heavy.yml", "authenticated_e2e (account)"),
  "heavy-business": unmeasured("certify-heavy.yml", "authenticated_e2e (business)"),
  "heavy-pr-public": unmeasured("certify-heavy-pr-auto.yml", "public_e2e"),
  "auth-concept": unmeasured("auth-concept-regression.yml", "auth_concept_e2e"),
  // Matrix: um baseline por label — skip do mobile nao mascara o desktop.
  "visual-mobile": unmeasured("visual-regression-onboarding.yml", "visual_e2e (mobile)"),
  "visual-tablet": unmeasured("visual-regression-onboarding.yml", "visual_e2e (tablet)"),
  "visual-desktop": unmeasured("visual-regression-onboarding.yml", "visual_e2e (desktop)"),
});

/** Identidade estavel do skip: arquivo normalizado + titulo. */
export function skipIdentity(skipped) {
  const file = String(skipped.file ?? "?").replace(/\\/g, "/");
  return `${file}::${skipped.title ?? "?"}`;
}

/**
 * Avalia os skips de uma run contra a entrada do job.
 * @returns {{ job: string, mode: string, ok: boolean, skipped: number,
 *   identities: string[], newIdentities: string[], staleIdentities: string[],
 *   overCeiling: boolean }}
 */
export function evaluateSkipBaseline(job, entry, skipped) {
  const identities = skipped.map(skipIdentity).sort();
  const base = {
    job,
    mode: entry.mode,
    skipped: skipped.length,
    identities,
    newIdentities: [],
    staleIdentities: [],
    overCeiling: false,
  };
  if (entry.mode === "unmeasured") return { ...base, ok: true };
  const allowed = new Set(entry.allowedSkipped ?? []);
  const present = new Set(identities);
  base.newIdentities = [...present].filter((id) => !allowed.has(id)).sort();
  base.staleIdentities = [...allowed].filter((id) => !present.has(id)).sort();
  base.overCeiling = skipped.length > (entry.maxSkipped ?? 0);
  return { ...base, ok: base.newIdentities.length === 0 && !base.overCeiling };
}

/** Candidato copiavel para medir um job unmeasured a partir de uma run. */
export function baselineCandidate(job, skipped, ignoredPatternIds) {
  return {
    job,
    maxSkipped: skipped.length,
    allowedSkipped: [...new Set(skipped.map(skipIdentity))].sort(),
    ignoredPatternIds: [...ignoredPatternIds].sort(),
  };
}
