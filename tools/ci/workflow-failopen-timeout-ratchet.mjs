#!/usr/bin/env node
// Ratchet estatico de workflows: timeout-minutes por job + superficie
// fail-open (continue-on-error, `|| true` e idioms mascarados em run:)
// + enforcers nomeados + secrets.* por workflow (SO NOMES, nunca valores;
// classificacao aponta o id C1-C7 do registry de credenciais).
// Baseline SSOT ao lado deste arquivo; reprova job novo sem baseline,
// remocao/aumento de timeout, job migrando p/ self-hosted ou self-hosted
// sem timeout, continue-on-error/`|| true`/idiom mascarado novo sem
// classificacao, enforcer removido ou sem if: always(), secrets.* novo
// ou em workflow novo sem classificacao no registry, permissions de
// topo/job alargadas ou removidas, trigger privilegiado novo
// (pull_request_target/workflow_run/issue_comment), uses: novo ou mais
// ocorrencias em tag mutavel (pin SHA/local passa), checkout com
// credencial persistida (implicita ou true) a mais, concurrency
// removida/grupo mudado/cancel-in-progress alargado (false->expr->true;
// grupo compartilhado entre workflows e serializacao de recurso) e
// environment de job removido/mudado e superficie de triggers
// (on: branches/tags/paths/paths-ignore/types/cron/inputs) mudada:
// alargar trigger de mutacao dispara deploy/PATCH/apply a mais e
// encolher trigger de gate apaga cobertura, entao qualquer mudanca
// exige re-baseline nomeado, e condicoes if: de job/step congeladas
// exatas (remover o guarda inputs.apply/event_name/fork liga mutacao
// em push/PR/fork; adicionar if: false ou trocar always()->success()
// desliga gate/enforcer em silencio) e dependencias needs:/strategy
// (matriz) de job congeladas exatas: remover needs do apply roda sem o
// inspect, remover aresta do status-check agregador esvazia o gate,
// adicionar needs a job sem dependencia pula o job se o alvo falhar ou
// for skipped, e remover perna da matriz ou fail-fast false->true
// encolhe cobertura em silencio. Reducao de timeout,
// null->valor e remocao de fail-open/secret passam (apertar nunca
// reprova). Nenhum teto novo e inventado aqui: valores so mudam com
// duracao medida em run real.
// Uso: node tools/ci/workflow-failopen-timeout-ratchet.mjs [--check|--fixtures|--write-baseline]
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const WORKFLOWS = join(ROOT, ".github", "workflows");
const BASELINE_PATH = join(HERE, "workflow-failopen-timeout-baseline.json");
// Workflow manual de retomada: fora do ratchet por decisao registrada no
// baseline (excluidos); qualquer outro arquivo entra automaticamente.
const EXCLUDED = new Set(["zz-resume-db-push.yml"]);
const OR_TRUE_RE = /\|\|\s*(true|:|exit 0)\b/;
// Idioms que mascaram falha dentro do run: sem continue-on-error.
// `|| true` fica na categoria propria (or_true); aqui entram os demais.
const MASKED_RUN_RE =
  /(^|\n)\s*set \+e\b|\|\|\s*(echo|printf)\b|;\s*true\s*($|\n)|ErrorActionPreference\s*=\s*["']Continue["']|-ErrorAction\s+SilentlyContinue\b/;
// So o NOME do secret; valor nunca e lido nem registrado. Ocorrencia em
// comentario tambem conta (fail-closed: classificar ou remover o texto).
const SECRET_RE = /secrets\.([A-Z][A-Z0-9_]*)/g;
// Triggers que rodam com token/secrets do repo base sobre codigo de PR
// ou de outro workflow: hoje 0 nos 23 workflows; aparecer exige baseline.
const RISKY_TRIGGERS = new Set(["pull_request_target", "workflow_run", "issue_comment"]);
const SHA_PIN_RE = /@[0-9a-f]{40}$/;
const isPinnedRef = (ref) =>
  SHA_PIN_RE.test(ref) || ref.startsWith("./") || /^docker:\/\/.*@sha256:[0-9a-f]{64}$/.test(ref);
const PERM_LEVEL = { none: 0, read: 1, write: 2 };
// null = sem permissions declarado (default do repo, desconhecido aqui);
// scalar read-all/write-all/none ou mapa escopo->nivel.
const permLevel = (perms, scope) => {
  if (perms == null) return null;
  if (typeof perms === "string") return perms === "write-all" ? 2 : perms === "read-all" ? 1 : 0;
  return PERM_LEVEL[perms[scope]] ?? 0;
};
const permScopes = (perms) =>
  perms && typeof perms === "object" ? Object.keys(perms) : [];
// true se `cur` concede algo alem de `old` (fail-closed p/ null: sair de
// null p/ qualquer write reprova; null->read/none e o aperto do lote
// permissions e passa; remover permissions declarado reprova).
function permBroadened(old, cur) {
  if (old == null) {
    if (cur == null) return false;
    if (typeof cur === "string") return cur === "write-all";
    return Object.values(cur).some((v) => (PERM_LEVEL[v] ?? 2) > 1);
  }
  if (cur == null) return true;
  const scopes = new Set([...permScopes(old), ...permScopes(cur)]);
  if (typeof old === "string" || typeof cur === "string") {
    // Scalar cobre todos os escopos: comparar nivel geral e escopos.
    if ((permLevel(cur, "contents") ?? 0) > (permLevel(old, "contents") ?? 0) &&
        typeof cur === "string") return true;
    for (const scope of scopes) {
      if ((permLevel(cur, scope) ?? 0) > (permLevel(old, scope) ?? 0)) return true;
    }
    return typeof cur === "string" && cur !== "none" && typeof old !== "string";
  }
  for (const scope of scopes) {
    if ((permLevel(cur, scope) ?? 0) > (permLevel(old, scope) ?? 0)) return true;
  }
  return false;
}

// concurrency: string = grupo com cancel default false; objeto pode ter
// cancel booleano ou expressao (ex.: so PR cancela). Rank fail-closed:
// false < expressao < true; expressao diferente exige re-baseline.
const normConcurrency = (c) => {
  if (c == null) return null;
  if (typeof c === "string") return { group: c, cancel: false };
  return { group: String(c.group ?? ""), cancel: c["cancel-in-progress"] ?? false };
};
const cancelRank = (cancel) => (cancel === true ? 2 : cancel === false ? 0 : 1);

// Superficie de triggers normalizada (arrays ordenados; descricao de
// input e cosmetica e fica fora, mas required/default/type congelam:
// apply default false virando true e mutacao por omissao). Chave de
// config desconhecida congela crua (fail-closed).
const sortedStrings = (v) =>
  (Array.isArray(v) ? v : [v]).map(String).sort();
function normTriggers(on) {
  const entries = typeof on === "string" ? [[on, null]]
    : Array.isArray(on) ? on.map((t) => [t, null])
    : on && typeof on === "object" ? Object.entries(on) : [];
  const out = {};
  for (const [trigger, cfg] of entries) {
    if (trigger === "schedule" && Array.isArray(cfg)) {
      out[trigger] = { cron: cfg.map((c) => String(c?.cron ?? "")).sort() };
      continue;
    }
    const norm = {};
    for (const [key, value] of Object.entries(cfg || {})) {
      if (["branches", "branches-ignore", "tags", "tags-ignore",
           "paths", "paths-ignore", "types", "workflows"].includes(key)) {
        norm[key] = sortedStrings(value);
      } else if (key === "inputs" && value && typeof value === "object") {
        norm.inputs = Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
          .map(([name, input]) => [name, {
            required: input?.required ?? null,
            default: input?.default ?? null,
            type: input?.type ?? null,
          }]));
      } else {
        norm[key] = value;
      }
    }
    out[trigger] = norm;
  }
  return out;
}

// Comparacao canonica: ordem de lista/chave nao e superficie.
const canon = (v) => Array.isArray(v) ? v.map(canon).sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y)))
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => x.localeCompare(y)).map(([k, x]) => [k, canon(x)]))
  : v;

// Condicao if: normalizada: wrapper ${{ }} e espacos nao sao superficie;
// boolean YAML (if: true/false) vira texto. Expressao em si congela exata.
const normCondition = (v) => v == null ? null
  : String(v).trim().replace(/^\$\{\{/, "").replace(/\}\}$/, "").replace(/\s+/g, " ").trim();

// needs: escalar ou lista; ordem nao e superficie (ordenado). Ausente
// vira [] so na normalizacao; o baseline guarda apenas jobs com needs
// ou strategy (esparso), e a comparacao por uniao pega entrada nova.
const normNeeds = (v) => v == null ? [] : sortedStrings(v);
// strategy: fail-fast/max-parallel/matrix congelam; chave desconhecida
// congela crua (fail-closed). Ausente = null (default fail-fast true
// do GitHub nao e declarado aqui; declarar ja e mudanca nomeada).
const normStrategy = (strategy) => {
  if (!strategy || typeof strategy !== "object") return null;
  const { "fail-fast": failFast, "max-parallel": maxParallel, matrix, ...rest } = strategy;
  return { fail_fast: failFast ?? null, max_parallel: maxParallel ?? null,
           matrix: matrix ?? null, ...rest };
};
// Pernas da matriz p/ o resumo: include puro conta as entradas; dimensoes
// contam o produto (include/exclude de dimensao nao sao modelados aqui,
// a superficie exata congela no baseline de qualquer forma).
const matrixLegs = (strategy) => {
  const matrix = strategy?.matrix;
  if (!matrix || typeof matrix !== "object") return 0;
  const dims = Object.entries(matrix).filter(([k]) => k !== "include" && k !== "exclude");
  if (!dims.length) return Array.isArray(matrix.include) ? matrix.include.length : 0;
  return dims.reduce((a, [, v]) => a * (Array.isArray(v) ? v.length : 1), 1);
};

const isSelfHosted = (runsOn) =>
  Array.isArray(runsOn) ? runsOn.includes("self-hosted") : runsOn === "self-hosted";

export function characterize(workflowsDir = WORKFLOWS) {
  const jobs = {};
  const continueOnError = [];
  const orTrue = [];
  const maskedRun = [];
  const workflowSecrets = new Set();
  const steps = {};
  const workflowPermissions = {};
  const jobPermissions = {};
  const riskyTriggers = [];
  const actionRefs = {};
  const checkoutCredentials = {};
  const workflowConcurrency = {};
  const jobConcurrency = {};
  const jobEnvironment = {};
  const workflowTriggers = {};
  const jobStepConditions = {};
  const jobDependencies = {};
  for (const name of readdirSync(workflowsDir).sort()) {
    if (!/\.ya?ml$/i.test(name) || EXCLUDED.has(name)) continue;
    const text = readFileSync(join(workflowsDir, name), "utf8");
    for (const m of text.matchAll(SECRET_RE)) workflowSecrets.add(`${name}::${m[1]}`);
    const doc = yaml.load(text) || {};
    workflowPermissions[name] = doc.permissions ?? null;
    workflowConcurrency[name] = normConcurrency(doc.concurrency);
    // js-yaml (YAML 1.1) pode ler a chave `on` como boolean true.
    const on = doc.on ?? doc[true];
    workflowTriggers[name] = normTriggers(on);
    jobStepConditions[name] = { jobs: {}, steps: {} };
    const triggerNames = Object.keys(workflowTriggers[name]);
    for (const t of triggerNames) {
      if (RISKY_TRIGGERS.has(t)) riskyTriggers.push(`${name}::${t}`);
    }
    for (const [jobId, job] of Object.entries(doc.jobs || {})) {
      if (!job || typeof job !== "object") continue;
      const jobKey = `${name}::${jobId}`;
      jobs[jobKey] = {
        timeout_minutes: job["timeout-minutes"] ?? null,
        runs_on: job["runs-on"] ?? null,
      };
      steps[jobKey] = [];
      const needs = normNeeds(job.needs);
      const strategy = normStrategy(job.strategy);
      if (needs.length || strategy) {
        (jobDependencies[name] ??= {})[jobId] = { needs, strategy };
      }
      jobStepConditions[name].jobs[jobId] = normCondition(job.if);
      jobStepConditions[name].steps[jobId] = [];
      if (job.permissions != null) jobPermissions[jobKey] = job.permissions;
      if (job.concurrency != null) jobConcurrency[jobKey] = normConcurrency(job.concurrency);
      if (job.environment != null) {
        jobEnvironment[jobKey] =
          typeof job.environment === "string" ? job.environment : String(job.environment.name ?? "");
      }
      // Reusable workflow: uses: no nivel do job tambem e superficie pin.
      if (typeof job.uses === "string") {
        const key = `${name}::${job.uses}`;
        actionRefs[key] = (actionRefs[key] || 0) + 1;
      }
      if (job["continue-on-error"] != null && job["continue-on-error"] !== false) {
        continueOnError.push(`${jobKey} (job)`);
      }
      for (const [i, step] of (job.steps || []).entries()) {
        if (!step || typeof step !== "object") continue;
        const label = step.name || step.uses || `step${i}`;
        if (typeof step.uses === "string") {
          const key = `${name}::${step.uses}`;
          actionRefs[key] = (actionRefs[key] || 0) + 1;
          if (/^actions\/checkout@/.test(step.uses)) {
            const persist = step.with?.["persist-credentials"];
            if (persist !== false && persist !== "false") {
              const entry = (checkoutCredentials[name] ??= { implicit: 0, explicit_true: 0 });
              if (persist === true || persist === "true") entry.explicit_true += 1;
              else entry.implicit += 1;
            }
          }
        }
        steps[jobKey].push({
          label,
          always: typeof step.if === "string" && /always\s*\(\)/.test(step.if),
        });
        if (step.if != null) {
          jobStepConditions[name].steps[jobId].push({ label, if: normCondition(step.if) });
        }
        if (step["continue-on-error"] != null && step["continue-on-error"] !== false) {
          continueOnError.push(`${jobKey}::${label}`);
        }
        if (typeof step.run === "string" && OR_TRUE_RE.test(step.run)) {
          orTrue.push(`${jobKey}::${label}`);
        }
        if (typeof step.run === "string" && MASKED_RUN_RE.test(step.run)) {
          maskedRun.push(`${jobKey}::${label}`);
        }
      }
    }
  }
  return {
    jobs,
    continue_on_error: continueOnError.sort(),
    or_true: orTrue.sort(),
    masked_run: maskedRun.sort(),
    workflow_secrets: [...workflowSecrets].sort(),
    steps,
    workflow_permissions: workflowPermissions,
    job_permissions: jobPermissions,
    risky_triggers: riskyTriggers.sort(),
    action_refs: actionRefs,
    checkout_credentials: checkoutCredentials,
    workflow_concurrency: workflowConcurrency,
    job_concurrency: jobConcurrency,
    job_environment: jobEnvironment,
    workflow_triggers: workflowTriggers,
    job_step_conditions: jobStepConditions,
    job_dependencies: jobDependencies,
  };
}

export function ratchetErrors(baseline, current) {
  const errors = [];
  const warnings = [];
  for (const [key, cur] of Object.entries(current.jobs)) {
    const old = baseline.jobs[key];
    if (!old) {
      errors.push(`job novo sem baseline: ${key} (registrar timeout explicito ou null justificado)`);
      continue;
    }
    if (old.timeout_minutes != null && cur.timeout_minutes == null) {
      errors.push(`timeout removido: ${key} ${old.timeout_minutes} -> null (default 360)`);
    } else if (
      old.timeout_minutes != null &&
      cur.timeout_minutes != null &&
      cur.timeout_minutes > old.timeout_minutes
    ) {
      errors.push(`timeout aumentou: ${key} ${old.timeout_minutes} -> ${cur.timeout_minutes}`);
    }
    if (isSelfHosted(cur.runs_on) && cur.timeout_minutes == null) {
      errors.push(`self-hosted sem timeout: ${key} (default 360 na maquina do dono)`);
    } else if (!isSelfHosted(old.runs_on) && isSelfHosted(cur.runs_on)) {
      errors.push(`job migrou p/ self-hosted sem re-baseline: ${key} (decisao registrada, nao carona)`);
    }
  }
  for (const key of Object.keys(baseline.jobs)) {
    if (!(key in current.jobs)) warnings.push(`baseline stale (job sumiu, baixar): ${key}`);
  }
  // Chave duplicada colapsaria no baseline e esconderia o segundo step.
  for (const [field, keys] of [
    ["continue-on-error", current.continue_on_error],
    ["or_true", current.or_true || []],
    ["masked_run", current.masked_run || []],
  ]) {
    const seen = new Set();
    for (const key of keys) {
      if (seen.has(key)) errors.push(`chave duplicada em ${field} (renomear step): ${key}`);
      seen.add(key);
    }
  }
  const classified = (field, currentKeys, label, hint) => {
    const known = new Set(Object.keys(baseline[field] || {}));
    for (const key of currentKeys || []) {
      if (!known.has(key)) errors.push(`${label} sem classificacao no baseline: ${key} (${hint})`);
    }
    for (const key of known) {
      if (!(currentKeys || []).includes(key)) {
        warnings.push(`baseline stale (${label} removido, baixar): ${key}`);
      }
    }
  };
  classified("continue_on_error", current.continue_on_error, "continue-on-error novo",
    "gate exige enforcer nomeado; transporte nao-gate exige justificativa");
  classified("or_true", current.or_true, "'|| true' novo", "justificar o mascaramento");
  classified("masked_run", current.masked_run, "idiom mascarado novo em run:",
    "set +e/Continue/SilentlyContinue/|| echo exigem enforcer ou captura-e-throw nomeado");
  classified("workflow_secrets", current.workflow_secrets, "secrets.* novo ou em workflow novo",
    "nome precisa existir no registry de credenciais C1-C7 com id/classe; nunca registrar valor");
  // Enforcer: step que transforma continue-on-error em gate. Sumir ou
  // perder o if: always() reabre o fail-open sem tocar nos steps mascarados.
  for (const [jobKey, enforcer] of Object.entries(baseline.enforcers || {})) {
    const step = (current.steps?.[jobKey] || []).find((s) => s.label === enforcer.step);
    if (!step) {
      errors.push(`enforcer removido/renomeado: ${jobKey}::${enforcer.step} (fail-open reaberto)`);
    } else if (enforcer.if_always && !step.always) {
      errors.push(`enforcer sem if: always(): ${jobKey}::${enforcer.step} (nao roda apos falha)`);
    }
  }
  classified("risky_triggers", current.risky_triggers, "trigger privilegiado novo",
    "pull_request_target/workflow_run/issue_comment rodam com token do repo base; exige desenho sem checkout de head nao confiavel");
  // Permissions de topo: alargar/remover reprova; apertar passa com aviso
  // p/ baixar o baseline (ex.: lote permissions null->contents:read).
  for (const [name, cur] of Object.entries(current.workflow_permissions || {})) {
    if (!(name in (baseline.workflow_permissions || {}))) {
      errors.push(`workflow novo sem baseline de permissions: ${name} (declarar permissions e registrar)`);
      continue;
    }
    const old = baseline.workflow_permissions[name];
    if (permBroadened(old, cur)) {
      errors.push(`permissions de topo alargadas/removidas: ${name} ${JSON.stringify(old)} -> ${JSON.stringify(cur)}`);
    } else if (JSON.stringify(old) !== JSON.stringify(cur)) {
      warnings.push(`permissions apertadas (baixar baseline): ${name} ${JSON.stringify(old)} -> ${JSON.stringify(cur)}`);
    }
  }
  for (const name of Object.keys(baseline.workflow_permissions || {})) {
    if (!(name in (current.workflow_permissions || {}))) {
      warnings.push(`baseline stale (workflow sumiu, baixar): ${name}`);
    }
  }
  // Permissions de job substituem as de topo (nao somam): entrada nova so
  // passa se nao concede alem do topo; remover so passa se o topo herdado
  // nao e mais largo que o job removido (topo null = herdar o default).
  const topOf = (jobKey) =>
    (current.workflow_permissions || {})[jobKey.split("::")[0]] ?? null;
  for (const [jobKey, cur] of Object.entries(current.job_permissions || {})) {
    const old = (baseline.job_permissions || {})[jobKey];
    if (old === undefined) {
      if (permBroadened(topOf(jobKey), cur)) {
        errors.push(`permissions de job novas alargando o topo: ${jobKey} ${JSON.stringify(cur)}`);
      }
    } else if (permBroadened(old, cur)) {
      errors.push(`permissions de job alargadas: ${jobKey} ${JSON.stringify(old)} -> ${JSON.stringify(cur)}`);
    }
  }
  for (const [jobKey, old] of Object.entries(baseline.job_permissions || {})) {
    if (!(jobKey in (current.job_permissions || {})) &&
        jobKey in current.jobs && permBroadened(old, topOf(jobKey))) {
      errors.push(`permissions de job removidas herdando topo mais largo: ${jobKey}`);
    }
  }
  // Pin de actions: par workflow::ref em tag mutavel novo, ou mais
  // ocorrencias do par, reprova; migrar p/ SHA/local passa (aperto).
  for (const [key, count] of Object.entries(current.action_refs || {})) {
    const ref = key.split("::").slice(1).join("::");
    if (isPinnedRef(ref)) continue;
    const old = (baseline.action_refs || {})[key];
    if (!old) {
      errors.push(`uses: em tag mutavel sem baseline: ${key} (pinar SHA ou classificar)`);
    } else if (count > old.count) {
      errors.push(`uses: em tag mutavel aumentou: ${key} ${old.count} -> ${count} (pinar SHA ou re-baseline)`);
    }
  }
  for (const key of Object.keys(baseline.action_refs || {})) {
    if (!(key in (current.action_refs || {}))) {
      warnings.push(`baseline stale (uses removido/pinado, baixar): ${key}`);
    }
  }
  // Checkout persiste o token no git config por default: implicito/true
  // a mais reprova; persist-credentials: false a mais passa.
  for (const [name, cur] of Object.entries(current.checkout_credentials || {})) {
    const old = (baseline.checkout_credentials || {})[name] || { implicit: 0, explicit_true: 0 };
    if (cur.implicit > old.implicit || cur.explicit_true > old.explicit_true) {
      errors.push(`checkout com credencial persistida aumentou: ${name} implicito ${old.implicit}->${cur.implicit} true ${old.explicit_true}->${cur.explicit_true} (persist-credentials: false ou justificar)`);
    }
  }
  // Concurrency serializa mutacao (deploy/PATCH/apply): remover, trocar
  // o grupo (quebra serializacao c/ runs em voo e grupos compartilhados
  // entre workflows) ou alargar cancel reprova; apertar passa c/ aviso.
  const concErrors = (label, old, cur) => {
    if (old == null) {
      if (cur != null) warnings.push(`concurrency adicionada (baixar baseline): ${label}`);
      return;
    }
    if (cur == null) {
      errors.push(`concurrency removida: ${label} (serializacao de mutacao perdida)`);
      return;
    }
    if (cur.group !== old.group) {
      errors.push(`concurrency group mudou: ${label} ${old.group} -> ${cur.group} (re-baseline nomeado; grupo pode ser compartilhado)`);
    }
    if (cancelRank(cur.cancel) > cancelRank(old.cancel) ||
        (cancelRank(old.cancel) === 1 && cur.cancel !== old.cancel)) {
      errors.push(`cancel-in-progress alargado: ${label} ${JSON.stringify(old.cancel)} -> ${JSON.stringify(cur.cancel)} (cancelar mutacao em voo deixa estado parcial)`);
    } else if (JSON.stringify(old) !== JSON.stringify(cur)) {
      warnings.push(`concurrency apertada (baixar baseline): ${label}`);
    }
  };
  for (const [name, cur] of Object.entries(current.workflow_concurrency || {})) {
    if (!(name in (baseline.workflow_concurrency || {}))) {
      errors.push(`workflow novo sem baseline de concurrency: ${name} (declarar grupo/cancel e registrar)`);
      continue;
    }
    concErrors(name, baseline.workflow_concurrency[name], cur);
  }
  for (const name of Object.keys(baseline.workflow_concurrency || {})) {
    if (!(name in (current.workflow_concurrency || {}))) {
      warnings.push(`baseline stale (workflow sumiu, baixar): ${name}`);
    }
  }
  for (const [jobKey, cur] of Object.entries(current.job_concurrency || {})) {
    const old = (baseline.job_concurrency || {})[jobKey];
    if (old === undefined) {
      if (cur.cancel !== false) {
        errors.push(`job concurrency nova com cancel != false: ${jobKey} ${JSON.stringify(cur.cancel)} (classificar)`);
      } else {
        warnings.push(`job concurrency adicionada (baixar baseline): ${jobKey}`);
      }
    } else {
      concErrors(jobKey, old, cur);
    }
  }
  for (const jobKey of Object.keys(baseline.job_concurrency || {})) {
    if (!(jobKey in (current.job_concurrency || {})) && jobKey in current.jobs) {
      errors.push(`job concurrency removida: ${jobKey} (serializacao perdida)`);
    }
  }
  // Environment: protecao (reviewers/branch policy) mora no GitHub, nao
  // no YAML; remover/trocar reprova, adicionar passa c/ aviso p/ criar a
  // protecao la (sem isso o environment nasce sem reviewers).
  for (const [jobKey, cur] of Object.entries(current.job_environment || {})) {
    const old = (baseline.job_environment || {})[jobKey];
    if (old === undefined) {
      warnings.push(`environment novo (criar protecao no GitHub e baixar baseline): ${jobKey} ${cur}`);
    } else if (old !== cur) {
      errors.push(`environment mudou: ${jobKey} ${old} -> ${cur} (re-baseline nomeado)`);
    }
  }
  for (const [jobKey, old] of Object.entries(baseline.job_environment || {})) {
    if (!(jobKey in (current.job_environment || {})) && jobKey in current.jobs) {
      errors.push(`environment removido: ${jobKey} ${old} (protecao de deploy perdida)`);
    }
  }
  // Triggers: superficie exata congelada. Adicionar trigger/path/branch
  // alarga quando a mutacao dispara; remover trigger/path de gate apaga
  // cobertura silenciosamente. Os dois lados exigem re-baseline nomeado
  // (reordenar lista nao muda a superficie e passa).
  for (const [name, cur] of Object.entries(current.workflow_triggers || {})) {
    const old = (baseline.workflow_triggers || {})[name];
    if (old === undefined) {
      errors.push(`workflow novo sem baseline de triggers: ${name} (registrar superficie on: e classificar mutacao/gate)`);
      continue;
    }
    for (const trigger of new Set([...Object.keys(old), ...Object.keys(cur)])) {
      if (JSON.stringify(canon(old[trigger] ?? null)) !== JSON.stringify(canon(cur[trigger] ?? null))) {
        errors.push(`trigger surface mudou: ${name}::${trigger} ${JSON.stringify(old[trigger] ?? null)} -> ${JSON.stringify(cur[trigger] ?? null)} (re-baseline nomeado; alargar mutacao ou encolher gate exige decisao)`);
      }
    }
  }
  for (const name of Object.keys(baseline.workflow_triggers || {})) {
    if (!(name in (current.workflow_triggers || {}))) {
      warnings.push(`baseline stale (workflow sumiu, baixar): ${name}`);
    }
  }
  // Condicoes if: superficie exata congelada por job. Remover/enfraquecer
  // guarda (inputs.apply, event_name != pull_request, fork) liga mutacao
  // onde nao devia; adicionar if: a job/step sem condicao (ex. false) ou
  // trocar always()->success() desliga gate/enforcer/cleanup. Os dois
  // lados exigem re-baseline nomeado; lista de steps e ordem-sensivel
  // (reordenar steps ja e mudanca de comportamento).
  for (const [name, cur] of Object.entries(current.job_step_conditions || {})) {
    const old = (baseline.job_step_conditions || {})[name];
    if (old === undefined) {
      errors.push(`workflow novo sem baseline de condicoes if: ${name} (registrar guardas de job/step e classificar mutacao/gate)`);
      continue;
    }
    const jobIds = new Set([...Object.keys(old.jobs || {}), ...Object.keys(cur.jobs || {})]);
    for (const jobId of jobIds) {
      const oldJobIf = (old.jobs || {})[jobId] ?? null;
      const curJobIf = (cur.jobs || {})[jobId] ?? null;
      if (oldJobIf !== curJobIf) {
        errors.push(`condicao if de job mudou: ${name}::${jobId} ${JSON.stringify(oldJobIf)} -> ${JSON.stringify(curJobIf)} (re-baseline nomeado; guarda de mutacao/gate)`);
      }
      const oldSteps = JSON.stringify((old.steps || {})[jobId] || []);
      const curSteps = JSON.stringify((cur.steps || {})[jobId] || []);
      if (oldSteps !== curSteps) {
        errors.push(`condicoes if de step mudaram: ${name}::${jobId} ${oldSteps} -> ${curSteps} (re-baseline nomeado; guarda de mutacao/gate)`);
      }
    }
  }
  for (const name of Object.keys(baseline.job_step_conditions || {})) {
    if (!(name in (current.job_step_conditions || {}))) {
      warnings.push(`baseline stale (workflow sumiu, baixar): ${name}`);
    }
  }
  // Dependencias needs:/strategy: superficie exata congelada (esparsa:
  // so jobs com needs ou matriz). Remover needs do apply roda sem o
  // inspect; remover aresta do agregador status-check esvazia o gate
  // (needs.<job>.result some do contexto); adicionar needs pula o job
  // se o alvo falhar/for skipped (skipped nao e falha: gate some sem
  // vermelho); remover perna da matriz ou fail-fast false->true (cancela
  // as pernas restantes na 1a falha) encolhe cobertura. Os dois lados
  // exigem re-baseline nomeado. Alvo inexistente/duplicado/auto/ciclo
  // reprova sempre: workflow invalido ou job que nunca roda.
  const jobIdsByWorkflow = {};
  for (const key of Object.keys(current.jobs || {})) {
    const [wf, jobId] = key.split("::");
    (jobIdsByWorkflow[wf] ??= new Set()).add(jobId);
  }
  for (const [name, curJobs] of Object.entries(current.job_dependencies || {})) {
    const oldJobs = (baseline.job_dependencies || {})[name];
    if (oldJobs === undefined) {
      errors.push(`workflow novo sem baseline de dependencias: ${name} (registrar needs/strategy e classificar gate/mutacao)`);
      continue;
    }
    for (const jobId of new Set([...Object.keys(oldJobs), ...Object.keys(curJobs)])) {
      if (JSON.stringify(canon(oldJobs[jobId] ?? null)) !== JSON.stringify(canon(curJobs[jobId] ?? null))) {
        errors.push(`dependencias needs/strategy mudaram: ${name}::${jobId} ${JSON.stringify(oldJobs[jobId] ?? null)} -> ${JSON.stringify(curJobs[jobId] ?? null)} (re-baseline nomeado; aresta de gate/apply ou perna de matriz)`);
      }
    }
    for (const [jobId, dep] of Object.entries(curJobs)) {
      const seen = new Set();
      for (const target of dep.needs || []) {
        if (seen.has(target)) errors.push(`needs duplicado: ${name}::${jobId} -> ${target}`);
        seen.add(target);
        if (target === jobId) errors.push(`needs de si mesmo: ${name}::${jobId}`);
        else if (!jobIdsByWorkflow[name]?.has(target)) {
          errors.push(`needs p/ job inexistente: ${name}::${jobId} -> ${target} (workflow invalido, job nunca roda)`);
        }
      }
    }
    // Ciclo de needs: nenhum job do ciclo roda (GitHub rejeita o grafo).
    const visit = (jobId, path) => {
      if (path.includes(jobId)) {
        errors.push(`ciclo de needs: ${name} ${[...path, jobId].join(" -> ")}`);
        return;
      }
      for (const target of curJobs[jobId]?.needs || []) visit(target, [...path, jobId]);
    };
    for (const jobId of Object.keys(curJobs)) visit(jobId, []);
  }
  for (const name of Object.keys(baseline.job_dependencies || {})) {
    if (!(name in (current.job_dependencies || {}))) {
      // Workflow segue existindo mas perdeu todas as arestas/matrizes:
      // a uniao acima nao roda sem entrada atual, entao reprova aqui.
      if (jobIdsByWorkflow[name]) {
        errors.push(`dependencias needs/strategy removidas: ${name} ${JSON.stringify(baseline.job_dependencies[name])} -> null (re-baseline nomeado)`);
      } else {
        warnings.push(`baseline stale (workflow sumiu, baixar): ${name}`);
      }
    }
  }
  return { errors, warnings };
}

function fixtures() {
  const base = {
    jobs: {
      "a.yml::j": { timeout_minutes: 30, runs_on: "ubuntu-latest" },
      "a.yml::k": { timeout_minutes: null, runs_on: "ubuntu-latest" },
      "b.yml::j": { timeout_minutes: 10, runs_on: "ubuntu-latest" },
    },
    continue_on_error: { "a.yml::j::Gate": "enforced-by-outcome (Enforce, outcome!=success falha)" },
    or_true: {},
    masked_run: {},
    workflow_secrets: { "a.yml::SUPABASE_ACCESS_TOKEN": "C2a registry-credenciais" },
    enforcers: { "a.yml::j": { step: "Enforce", if_always: true } },
    workflow_permissions: { "a.yml": { contents: "read" }, "b.yml": null },
    job_permissions: { "a.yml::j": { contents: "read", "id-token": "write" }, "b.yml::j": { contents: "read" } },
    risky_triggers: {},
    action_refs: { "a.yml::actions/checkout@v6": { count: 1, classificacao: "tag-mutavel" } },
    checkout_credentials: { "a.yml": { implicit: 1, explicit_true: 0 } },
    workflow_concurrency: {
      "a.yml": { group: "g-a", cancel: true },
      "b.yml": { group: "g-b", cancel: false },
    },
    job_concurrency: { "a.yml::j": { group: "fixture-compartilhado", cancel: false } },
    job_environment: { "a.yml::j": "production" },
    workflow_triggers: {
      "a.yml": { push: { branches: ["main"], paths: ["src/**", ".github/workflows/a.yml"] }, pull_request: { branches: ["main"] } },
      "b.yml": { workflow_dispatch: { inputs: { apply: { required: true, default: false, type: null } } } },
    },
    job_step_conditions: {
      "a.yml": { jobs: { j: "github.event_name != 'pull_request'", k: null }, steps: { j: [{ label: "Enforce", if: "always()" }], k: [] } },
      "b.yml": { jobs: { j: "inputs.apply == true" }, steps: { j: [] } },
    },
    job_dependencies: {
      "a.yml": { k: { needs: ["j"], strategy: null } },
      "b.yml": { j: { needs: [], strategy: { fail_fast: false, max_parallel: null, matrix: { include: [{ label: "mobile" }, { label: "desktop" }] } } } },
    },
  };
  const cur = (patch) => ({
    jobs: {
      "a.yml::j": { timeout_minutes: 30, runs_on: "ubuntu-latest" },
      "a.yml::k": { timeout_minutes: null, runs_on: "ubuntu-latest" },
      "b.yml::j": { timeout_minutes: 10, runs_on: "ubuntu-latest" },
    },
    continue_on_error: ["a.yml::j::Gate"],
    or_true: [],
    masked_run: [],
    workflow_secrets: ["a.yml::SUPABASE_ACCESS_TOKEN"],
    steps: { "a.yml::j": [{ label: "Gate", always: false }, { label: "Enforce", always: true }] },
    workflow_permissions: { "a.yml": { contents: "read" }, "b.yml": null },
    job_permissions: { "a.yml::j": { contents: "read", "id-token": "write" }, "b.yml::j": { contents: "read" } },
    risky_triggers: [],
    action_refs: { "a.yml::actions/checkout@v6": 1 },
    checkout_credentials: { "a.yml": { implicit: 1, explicit_true: 0 } },
    workflow_concurrency: {
      "a.yml": { group: "g-a", cancel: true },
      "b.yml": { group: "g-b", cancel: false },
    },
    job_concurrency: { "a.yml::j": { group: "fixture-compartilhado", cancel: false } },
    job_environment: { "a.yml::j": "production" },
    workflow_triggers: {
      "a.yml": { push: { branches: ["main"], paths: ["src/**", ".github/workflows/a.yml"] }, pull_request: { branches: ["main"] } },
      "b.yml": { workflow_dispatch: { inputs: { apply: { required: true, default: false, type: null } } } },
    },
    job_step_conditions: {
      "a.yml": { jobs: { j: "github.event_name != 'pull_request'", k: null }, steps: { j: [{ label: "Enforce", if: "always()" }], k: [] } },
      "b.yml": { jobs: { j: "inputs.apply == true" }, steps: { j: [] } },
    },
    job_dependencies: {
      "a.yml": { k: { needs: ["j"], strategy: null } },
      "b.yml": { j: { needs: [], strategy: { fail_fast: false, max_parallel: null, matrix: { include: [{ label: "mobile" }, { label: "desktop" }] } } } },
    },
    ...patch,
  });
  const jobs = (j, k) => ({ jobs: { "a.yml::j": j, "a.yml::k": k, "b.yml::j": { timeout_minutes: 10, runs_on: "ubuntu-latest" } } });
  const cases = [
    ["timeout aumento reprova", cur(jobs({ timeout_minutes: 31, runs_on: "ubuntu-latest" }, { timeout_minutes: null, runs_on: "ubuntu-latest" })), true],
    ["timeout remocao reprova", cur(jobs({ timeout_minutes: null, runs_on: "ubuntu-latest" }, { timeout_minutes: null, runs_on: "ubuntu-latest" })), true],
    ["job novo reprova", cur({ jobs: { ...base.jobs, "a.yml::novo": { timeout_minutes: 10, runs_on: "ubuntu-latest" } } }), true],
    ["continue-on-error novo reprova", cur({ continue_on_error: ["a.yml::j::Gate", "a.yml::j::Outro"] }), true],
    ["or-true novo reprova", cur({ or_true: ["a.yml::j::Gate"] }), true],
    ["idiom mascarado novo reprova", cur({ masked_run: ["a.yml::j::Gate"] }), true],
    ["secret novo reprova", cur({ workflow_secrets: ["a.yml::SUPABASE_ACCESS_TOKEN", "a.yml::NOVO_SECRET"] }), true],
    ["secret conhecido em workflow novo reprova", cur({ workflow_secrets: ["a.yml::SUPABASE_ACCESS_TOKEN", "b.yml::SUPABASE_ACCESS_TOKEN"] }), true],
    ["enforcer removido reprova", cur({ steps: { "a.yml::j": [{ label: "Gate", always: false }] } }), true],
    ["enforcer sem always reprova", cur({ steps: { "a.yml::j": [{ label: "Gate", always: false }, { label: "Enforce", always: false }] } }), true],
    ["migracao self-hosted reprova", cur(jobs({ timeout_minutes: 30, runs_on: ["self-hosted", "windows"] }, { timeout_minutes: null, runs_on: "ubuntu-latest" })), true],
    ["self-hosted sem timeout reprova", cur(jobs({ timeout_minutes: 30, runs_on: "ubuntu-latest" }, { timeout_minutes: null, runs_on: ["self-hosted"] })), true],
    ["chave coe duplicada reprova", cur({ continue_on_error: ["a.yml::j::Gate", "a.yml::j::Gate"] }), true],
    ["timeout reducao passa", cur(jobs({ timeout_minutes: 10, runs_on: "ubuntu-latest" }, { timeout_minutes: null, runs_on: "ubuntu-latest" })), false],
    ["null->valor passa", cur(jobs({ timeout_minutes: 30, runs_on: "ubuntu-latest" }, { timeout_minutes: 15, runs_on: "ubuntu-latest" })), false],
    ["remover fail-open passa", cur({ continue_on_error: [] }), false],
    ["remover secret passa", cur({ workflow_secrets: [] }), false],
    ["igual passa", cur({}), false],
    ["permissions topo read->write reprova", cur({ workflow_permissions: { "a.yml": { contents: "write" }, "b.yml": null } }), true],
    ["permissions topo removidas reprova", cur({ workflow_permissions: { "a.yml": null, "b.yml": null } }), true],
    ["permissions topo escopo novo write reprova", cur({ workflow_permissions: { "a.yml": { contents: "read", "pull-requests": "write" }, "b.yml": null } }), true],
    ["permissions null->write reprova", cur({ workflow_permissions: { "a.yml": { contents: "read" }, "b.yml": { contents: "write" } } }), true],
    ["workflow novo sem baseline permissions reprova", cur({ workflow_permissions: { "a.yml": { contents: "read" }, "b.yml": null, "c.yml": { contents: "read" } } }), true],
    ["permissions null->read passa (lote permissions)", cur({ workflow_permissions: { "a.yml": { contents: "read" }, "b.yml": { contents: "read" } } }), false],
    ["permissions read->none passa", cur({ workflow_permissions: { "a.yml": { contents: "none" }, "b.yml": null } }), false],
    ["job permissions novas alargando topo reprova", cur({ job_permissions: { "a.yml::j": { contents: "read", "id-token": "write" }, "b.yml::j": { contents: "read" }, "a.yml::k": { contents: "write" } } }), true],
    ["job permissions removidas herdando null reprova", cur({ job_permissions: { "a.yml::j": { contents: "read", "id-token": "write" } } }), true],
    ["job permissions removidas herdando read passa", cur({ job_permissions: { "b.yml::j": { contents: "read" } } }), false],
    ["pull_request_target novo reprova", cur({ risky_triggers: ["a.yml::pull_request_target"] }), true],
    ["workflow_run novo reprova", cur({ risky_triggers: ["a.yml::workflow_run"] }), true],
    ["uses tag nova reprova", cur({ action_refs: { "a.yml::actions/checkout@v6": 1, "a.yml::actions/checkout@v7": 1 } }), true],
    ["uses tag em workflow novo reprova", cur({ action_refs: { "a.yml::actions/checkout@v6": 1, "b.yml::actions/checkout@v6": 1 } }), true],
    ["uses tag ocorrencias a mais reprova", cur({ action_refs: { "a.yml::actions/checkout@v6": 2 } }), true],
    ["uses pin SHA passa", cur({ action_refs: { "a.yml::actions/checkout@0123456789abcdef0123456789abcdef01234567": 1 } }), false],
    ["uses local passa", cur({ action_refs: { "a.yml::./.github/actions/local": 1 } }), false],
    ["checkout implicito a mais reprova", cur({ checkout_credentials: { "a.yml": { implicit: 2, explicit_true: 0 } } }), true],
    ["checkout true novo reprova", cur({ checkout_credentials: { "a.yml": { implicit: 1, explicit_true: 1 } } }), true],
    ["checkout persist false a mais passa", cur({ checkout_credentials: {} }), false],
    ["checkout implicito em workflow sem baseline reprova", cur({ checkout_credentials: { "a.yml": { implicit: 1, explicit_true: 0 }, "b.yml": { implicit: 1, explicit_true: 0 } } }), true],
    ["cancel false->true topo reprova", cur({ workflow_concurrency: { "a.yml": { group: "g-a", cancel: true }, "b.yml": { group: "g-b", cancel: true } } }), true],
    ["cancel false->expr topo reprova", cur({ workflow_concurrency: { "a.yml": { group: "g-a", cancel: true }, "b.yml": { group: "g-b", cancel: "${{ true }}" } } }), true],
    ["concurrency topo removida reprova", cur({ workflow_concurrency: { "a.yml": null, "b.yml": { group: "g-b", cancel: false } } }), true],
    ["concurrency group mudado reprova", cur({ workflow_concurrency: { "a.yml": { group: "g-outro", cancel: true }, "b.yml": { group: "g-b", cancel: false } } }), true],
    ["workflow novo sem baseline concurrency reprova", cur({ workflow_concurrency: { "a.yml": { group: "g-a", cancel: true }, "b.yml": { group: "g-b", cancel: false }, "c.yml": null } }), true],
    ["job concurrency group compartilhado mudado reprova", cur({ job_concurrency: { "a.yml::j": { group: "so-meu", cancel: false } } }), true],
    ["job concurrency removida reprova", cur({ job_concurrency: {} }), true],
    ["job concurrency nova com cancel true reprova", cur({ job_concurrency: { "a.yml::j": { group: "fixture-compartilhado", cancel: false }, "a.yml::k": { group: "g-k", cancel: true } } }), true],
    ["environment removido reprova", cur({ job_environment: {} }), true],
    ["environment mudado reprova", cur({ job_environment: { "a.yml::j": "staging" } }), true],
    ["cancel true->false topo passa", cur({ workflow_concurrency: { "a.yml": { group: "g-a", cancel: false }, "b.yml": { group: "g-b", cancel: false } } }), false],
    ["cancel true->expr so-PR passa", cur({ workflow_concurrency: { "a.yml": { group: "g-a", cancel: "${{ github.event_name == 'pull_request' }}" }, "b.yml": { group: "g-b", cancel: false } } }), false],
    ["environment novo passa", cur({ job_environment: { "a.yml::j": "production", "a.yml::k": "production" } }), false],
    ["trigger schedule novo reprova", cur({ workflow_triggers: { "a.yml": { push: { branches: ["main"], paths: ["src/**", ".github/workflows/a.yml"] }, pull_request: { branches: ["main"] }, schedule: { cron: ["0 3 * * 1"] } }, "b.yml": { workflow_dispatch: { inputs: { apply: { required: true, default: false, type: null } } } } } }), true],
    ["paths removidos de mutacao reprova (dispara em todo push)", cur({ workflow_triggers: { "a.yml": { push: { branches: ["main"] }, pull_request: { branches: ["main"] } }, "b.yml": { workflow_dispatch: { inputs: { apply: { required: true, default: false, type: null } } } } } }), true],
    ["path novo reprova ate re-baseline", cur({ workflow_triggers: { "a.yml": { push: { branches: ["main"], paths: ["src/**", ".github/workflows/a.yml", "supabase/**"] }, pull_request: { branches: ["main"] } }, "b.yml": { workflow_dispatch: { inputs: { apply: { required: true, default: false, type: null } } } } } }), true],
    ["trigger de gate removido reprova (cobertura some)", cur({ workflow_triggers: { "a.yml": { push: { branches: ["main"], paths: ["src/**", ".github/workflows/a.yml"] } }, "b.yml": { workflow_dispatch: { inputs: { apply: { required: true, default: false, type: null } } } } } }), true],
    ["branches main->todas reprova", cur({ workflow_triggers: { "a.yml": { push: { branches: ["**"], paths: ["src/**", ".github/workflows/a.yml"] }, pull_request: { branches: ["main"] } }, "b.yml": { workflow_dispatch: { inputs: { apply: { required: true, default: false, type: null } } } } } }), true],
    ["input apply default false->true reprova", cur({ workflow_triggers: { "a.yml": { push: { branches: ["main"], paths: ["src/**", ".github/workflows/a.yml"] }, pull_request: { branches: ["main"] } }, "b.yml": { workflow_dispatch: { inputs: { apply: { required: true, default: true, type: null } } } } } }), true],
    ["workflow novo sem baseline triggers reprova", cur({ workflow_triggers: { "a.yml": { push: { branches: ["main"], paths: ["src/**", ".github/workflows/a.yml"] }, pull_request: { branches: ["main"] } }, "b.yml": { workflow_dispatch: { inputs: { apply: { required: true, default: false, type: null } } } }, "c.yml": { push: { branches: ["main"] } } } }), true],
    ["guarda inputs.apply de job removido reprova (apply liga em push)", cur({ job_step_conditions: { "a.yml": { jobs: { j: "github.event_name != 'pull_request'", k: null }, steps: { j: [{ label: "Enforce", if: "always()" }], k: [] } }, "b.yml": { jobs: { j: null }, steps: { j: [] } } } }), true],
    ["guarda inputs.apply enfraquecido reprova", cur({ job_step_conditions: { "a.yml": { jobs: { j: "github.event_name != 'pull_request'", k: null }, steps: { j: [{ label: "Enforce", if: "always()" }], k: [] } }, "b.yml": { jobs: { j: "inputs.apply == true || github.event_name == 'push'" }, steps: { j: [] } } } }), true],
    ["guarda event_name de job removido reprova (mutacao em PR)", cur({ job_step_conditions: { "a.yml": { jobs: { j: null, k: null }, steps: { j: [{ label: "Enforce", if: "always()" }], k: [] } }, "b.yml": { jobs: { j: "inputs.apply == true" }, steps: { j: [] } } } }), true],
    ["if false novo em job reprova (gate desligado)", cur({ job_step_conditions: { "a.yml": { jobs: { j: "github.event_name != 'pull_request'", k: "false" }, steps: { j: [{ label: "Enforce", if: "always()" }], k: [] } }, "b.yml": { jobs: { j: "inputs.apply == true" }, steps: { j: [] } } } }), true],
    ["if novo em step sem condicao reprova", cur({ job_step_conditions: { "a.yml": { jobs: { j: "github.event_name != 'pull_request'", k: null }, steps: { j: [{ label: "Enforce", if: "always()" }, { label: "Gate", if: "false" }], k: [] } }, "b.yml": { jobs: { j: "inputs.apply == true" }, steps: { j: [] } } } }), true],
    ["always trocado por success em step reprova (enforcer pula apos falha)", cur({ job_step_conditions: { "a.yml": { jobs: { j: "github.event_name != 'pull_request'", k: null }, steps: { j: [{ label: "Enforce", if: "success()" }], k: [] } }, "b.yml": { jobs: { j: "inputs.apply == true" }, steps: { j: [] } } } }), true],
    ["condicao de step removida reprova", cur({ job_step_conditions: { "a.yml": { jobs: { j: "github.event_name != 'pull_request'", k: null }, steps: { j: [], k: [] } }, "b.yml": { jobs: { j: "inputs.apply == true" }, steps: { j: [] } } } }), true],
    ["workflow novo sem baseline condicoes reprova", cur({ job_step_conditions: { "a.yml": { jobs: { j: "github.event_name != 'pull_request'", k: null }, steps: { j: [{ label: "Enforce", if: "always()" }], k: [] } }, "b.yml": { jobs: { j: "inputs.apply == true" }, steps: { j: [] } }, "c.yml": { jobs: { j: null }, steps: { j: [] } } } }), true],
    ["needs removido reprova (apply sem inspect / agregador sem aresta)", cur({ job_dependencies: { "b.yml": { j: { needs: [], strategy: { fail_fast: false, max_parallel: null, matrix: { include: [{ label: "mobile" }, { label: "desktop" }] } } } } } }), true],
    ["needs novo em job sem dependencia reprova (pula se alvo falhar/skipped)", cur({ job_dependencies: { "a.yml": { j: { needs: ["k"], strategy: null }, k: { needs: ["j"], strategy: null } }, "b.yml": { j: { needs: [], strategy: { fail_fast: false, max_parallel: null, matrix: { include: [{ label: "mobile" }, { label: "desktop" }] } } } } } }), true],
    ["needs p/ job inexistente reprova", cur({ job_dependencies: { "a.yml": { k: { needs: ["zzz"], strategy: null } }, "b.yml": { j: { needs: [], strategy: { fail_fast: false, max_parallel: null, matrix: { include: [{ label: "mobile" }, { label: "desktop" }] } } } } } }), true],
    ["needs duplicado reprova", cur({ job_dependencies: { "a.yml": { k: { needs: ["j", "j"], strategy: null } }, "b.yml": { j: { needs: [], strategy: { fail_fast: false, max_parallel: null, matrix: { include: [{ label: "mobile" }, { label: "desktop" }] } } } } } }), true],
    ["ciclo de needs reprova", cur({ job_dependencies: { "a.yml": { j: { needs: ["k"], strategy: null }, k: { needs: ["j"], strategy: null } }, "b.yml": { j: { needs: [], strategy: { fail_fast: false, max_parallel: null, matrix: { include: [{ label: "mobile" }, { label: "desktop" }] } } } } } }), true],
    ["perna da matriz removida reprova (cobertura some)", cur({ job_dependencies: { "a.yml": { k: { needs: ["j"], strategy: null } }, "b.yml": { j: { needs: [], strategy: { fail_fast: false, max_parallel: null, matrix: { include: [{ label: "mobile" }] } } } } } }), true],
    ["fail-fast false->true reprova (cancela pernas restantes)", cur({ job_dependencies: { "a.yml": { k: { needs: ["j"], strategy: null } }, "b.yml": { j: { needs: [], strategy: { fail_fast: true, max_parallel: null, matrix: { include: [{ label: "mobile" }, { label: "desktop" }] } } } } } }), true],
    ["max-parallel novo reprova ate re-baseline", cur({ job_dependencies: { "a.yml": { k: { needs: ["j"], strategy: null } }, "b.yml": { j: { needs: [], strategy: { fail_fast: false, max_parallel: 1, matrix: { include: [{ label: "mobile" }, { label: "desktop" }] } } } } } }), true],
    ["workflow novo com needs sem baseline reprova", cur({ job_dependencies: { "a.yml": { k: { needs: ["j"], strategy: null } }, "b.yml": { j: { needs: [], strategy: { fail_fast: false, max_parallel: null, matrix: { include: [{ label: "mobile" }, { label: "desktop" }] } } } }, "c.yml": { j: { needs: ["k"], strategy: null } } } }), true],
    ["reordenar pernas do include passa", cur({ job_dependencies: { "a.yml": { k: { needs: ["j"], strategy: null } }, "b.yml": { j: { needs: [], strategy: { fail_fast: false, max_parallel: null, matrix: { include: [{ label: "desktop" }, { label: "mobile" }] } } } } } }), false],
    ["reordenar paths passa", cur({ workflow_triggers: { "a.yml": { push: { branches: ["main"], paths: [".github/workflows/a.yml", "src/**"] }, pull_request: { branches: ["main"] } }, "b.yml": { workflow_dispatch: { inputs: { apply: { required: true, default: false, type: null } } } } } }), false],
  ];
  const normCases = [
    ["wrapper/espacos nao sao superficie", normCondition("${{ inputs.apply  ==   true }}") === "inputs.apply == true"],
    ["boolean false vira texto", normCondition(false) === "false"],
    ["ausente vira null", normCondition(undefined) === null],
    ["needs escalar vira lista", JSON.stringify(normNeeds("inspect")) === '["inspect"]'],
    ["needs lista ordenada", JSON.stringify(normNeeds(["b", "a"])) === '["a","b"]'],
    ["needs ausente vira []", JSON.stringify(normNeeds(undefined)) === "[]"],
    ["strategy ausente vira null", normStrategy(undefined) === null],
    ["strategy fail-fast preservado", normStrategy({ "fail-fast": false, matrix: { include: [1, 2, 3] } }).fail_fast === false],
    ["matrixLegs include puro conta pernas", matrixLegs({ matrix: { include: [1, 2, 3] } }) === 3],
  ];
  for (const [name, good] of normCases) console.log(`${good ? "PASS" : "FAIL"} fixture norm ${name}`);
  let ok = normCases.filter(([, good]) => good).length;
  for (const [name, current, shouldFail] of cases) {
    const { errors } = ratchetErrors(base, current);
    const good = (errors.length > 0) === shouldFail;
    ok += good;
    console.log(`${good ? "PASS" : "FAIL"} fixture ${name}: ${errors.join("; ") || "sem erro"}`);
  }
  console.log(`fixtures ${ok}/${cases.length + normCases.length}`);
  return ok === cases.length + normCases.length ? 0 : 1;
}

function main() {
  const mode = process.argv[2] || "--check";
  if (mode === "--fixtures") return fixtures();
  const current = characterize();
  if (mode === "--write-baseline") {
    // Classificacoes existentes sao preservadas; entrada nova nasce
    // "unclassified" e deve ser classificada a mao antes do commit.
    // Enforcers sao sempre manuais (quem transforma mascara em gate).
    let previous = {};
    try { previous = JSON.parse(readFileSync(BASELINE_PATH, "utf8")); } catch { /* primeira escrita */ }
    const classify = (keys, old) =>
      Object.fromEntries(keys.map((k) => [k, old?.[k] ?? "unclassified"]));
    const baseline = {
      base: "efaa193e7",
      excluidos: [...EXCLUDED],
      jobs: current.jobs,
      continue_on_error: classify(current.continue_on_error, previous.continue_on_error),
      or_true: classify(current.or_true, previous.or_true),
      masked_run: classify(current.masked_run, previous.masked_run),
      workflow_secrets: classify(current.workflow_secrets, previous.workflow_secrets),
      enforcers: previous.enforcers || {},
      workflow_permissions: current.workflow_permissions,
      workflow_permissions_notas: previous.workflow_permissions_notas || {},
      job_permissions: current.job_permissions,
      risky_triggers: classify(current.risky_triggers, previous.risky_triggers),
      action_refs: Object.fromEntries(Object.entries(current.action_refs).map(([k, count]) => [
        k,
        { count, classificacao: previous.action_refs?.[k]?.classificacao ??
            (isPinnedRef(k.split("::").slice(1).join("::")) ? "pin-sha-ou-local" : "unclassified") },
      ])),
      checkout_credentials: current.checkout_credentials,
      checkout_credentials_notas: previous.checkout_credentials_notas || {},
      workflow_concurrency: current.workflow_concurrency,
      job_concurrency: current.job_concurrency,
      job_environment: current.job_environment,
      concurrency_notas: previous.concurrency_notas || {},
      workflow_triggers: current.workflow_triggers,
      trigger_notas: previous.trigger_notas || {},
      job_step_conditions: current.job_step_conditions,
      condition_notas: previous.condition_notas || {},
      job_dependencies: current.job_dependencies,
      dependency_notas: previous.dependency_notas || {},
    };
    writeFileSync(BASELINE_PATH, JSON.stringify(baseline, null, 1) + "\n");
    console.log(`baseline escrito: ${Object.keys(current.jobs).length} jobs, ${current.continue_on_error.length} continue-on-error, ${current.or_true.length} or-true, ${current.masked_run.length} masked-run, ${current.workflow_secrets.length} workflow-secrets, ${Object.keys(current.workflow_permissions).length} workflow-permissions, ${Object.keys(current.action_refs).length} action-refs`);
    return 0;
  }
  const baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
  const unclassified = [
    ...Object.entries(baseline.continue_on_error || {}),
    ...Object.entries(baseline.or_true || {}),
    ...Object.entries(baseline.masked_run || {}),
    ...Object.entries(baseline.workflow_secrets || {}),
    ...Object.entries(baseline.risky_triggers || {}),
    ...Object.entries(baseline.action_refs || {}).map(([k, v]) => [k, v.classificacao]),
  ].filter(([, v]) => v === "unclassified").map(([k]) => k);
  const { errors, warnings } = ratchetErrors(baseline, current);
  for (const key of unclassified) errors.push(`entrada sem classificacao no baseline: ${key}`);
  const unbounded = Object.entries(current.jobs).filter(([, v]) => v.timeout_minutes == null);
  const selfHostedUnbounded = unbounded.filter(([, v]) => isSelfHosted(v.runs_on));
  console.log(
    `jobs=${Object.keys(current.jobs).length} com_timeout=${Object.keys(current.jobs).length - unbounded.length} ` +
    `sem_timeout(default360)=${unbounded.length} self_hosted_sem_timeout=${selfHostedUnbounded.length} ` +
    `continue_on_error=${current.continue_on_error.length} or_true=${current.or_true.length} ` +
    `masked_run=${current.masked_run.length} workflow_secrets=${current.workflow_secrets.length} ` +
    `enforcers=${Object.keys(baseline.enforcers || {}).length} ` +
    `workflows=${Object.keys(current.workflow_permissions).length} ` +
    `sem_permissions=${Object.values(current.workflow_permissions).filter((v) => v == null).length} ` +
    `job_permissions=${Object.keys(current.job_permissions).length} ` +
    `risky_triggers=${current.risky_triggers.length} ` +
    `action_ref_pairs=${Object.keys(current.action_refs).length} ` +
    `uses=${Object.values(current.action_refs).reduce((a, b) => a + b, 0)} ` +
    `sha_pinned=${Object.keys(current.action_refs).filter((k) => isPinnedRef(k.split("::").slice(1).join("::"))).length} ` +
    `checkout_implicit=${Object.values(current.checkout_credentials).reduce((a, v) => a + v.implicit, 0)} ` +
    `checkout_true=${Object.values(current.checkout_credentials).reduce((a, v) => a + v.explicit_true, 0)} ` +
    `conc_workflows=${Object.values(current.workflow_concurrency).filter(Boolean).length} ` +
    `conc_cancel_true=${Object.values(current.workflow_concurrency).filter((v) => v?.cancel === true).length} ` +
    `conc_cancel_expr=${Object.values(current.workflow_concurrency).filter((v) => v && typeof v.cancel === "string").length} ` +
    `job_concurrency=${Object.keys(current.job_concurrency).length} ` +
    `environments=${Object.keys(current.job_environment).length} ` +
    `trigger_pairs=${Object.values(current.workflow_triggers).reduce((a, t) => a + Object.keys(t).length, 0)} ` +
    `push=${Object.values(current.workflow_triggers).filter((t) => t.push).length} ` +
    `pull_request=${Object.values(current.workflow_triggers).filter((t) => t.pull_request).length} ` +
    `dispatch=${Object.values(current.workflow_triggers).filter((t) => t.workflow_dispatch).length} ` +
    `schedule=${Object.values(current.workflow_triggers).filter((t) => t.schedule).length} ` +
    `push_sem_branches=${Object.values(current.workflow_triggers).filter((t) => t.push && !t.push.branches && !t.push.tags).length} ` +
    `job_ifs=${Object.values(current.job_step_conditions).reduce((a, c) => a + Object.values(c.jobs).filter(Boolean).length, 0)} ` +
    `step_ifs=${Object.values(current.job_step_conditions).reduce((a, c) => a + Object.values(c.steps).reduce((x, l) => x + l.length, 0), 0)} ` +
    `apply_guards=${Object.values(current.job_step_conditions).reduce((a, c) => a + Object.values(c.jobs).filter((v) => v && v.includes("inputs.apply")).length, 0)} ` +
    `needs_jobs=${Object.values(current.job_dependencies).reduce((a, w) => a + Object.values(w).filter((d) => d.needs.length).length, 0)} ` +
    `needs_edges=${Object.values(current.job_dependencies).reduce((a, w) => a + Object.values(w).reduce((x, d) => x + d.needs.length, 0), 0)} ` +
    `matrix_jobs=${Object.values(current.job_dependencies).reduce((a, w) => a + Object.values(w).filter((d) => d.strategy).length, 0)} ` +
    `matrix_legs=${Object.values(current.job_dependencies).reduce((a, w) => a + Object.values(w).reduce((x, d) => x + matrixLegs(d.strategy), 0), 0)}`, 
  );
  for (const w of warnings) console.log("WARN", w);
  for (const e of errors) console.log("ERRO", e);
  console.log("RATCHET", errors.length ? "FAIL" : "PASS");
  return errors.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
