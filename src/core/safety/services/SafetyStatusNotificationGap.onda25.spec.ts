import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Onda 25 (Comunidade B) — transições de status safety sem notificação
 * + correção do CHECK de auditoria do rascunho da onda 24.
 *
 * Caracterização congelada (HEAD efaa193e7):
 * 1. Criação notifica (3 triggers AFTER INSERT de enqueue: alerta,
 *    incidente, share; evidence é só auditoria), mas as transições
 *    acknowledged/resolved/false_alarm (alerta) e
 *    investigating/resolved/dismissed (incidente) das RPCs G71 só
 *    escrevem safety_audit_log — nenhum enqueue_notification, nenhum
 *    produtor dos eventos de status em migrations. Quem acionou o
 *    SOS nunca é avisado de que foi reconhecido/resolvido.
 * 2. O CHECK final de safety_audit_log.action é allowlist fechada de
 *    9 ações (20260917032803) e NÃO contém
 *    'notification_enqueue_skipped': o Bloco A do rascunho da onda 24
 *    falharia no CHECK ao registrar o skip (o validador da onda 24
 *    conferiu regex, não a allowlist). Promoção exige expandir o
 *    CHECK na mesma migration.
 *
 * Ratchet: congela a dívida e impõe contrato a redefinições futuras —
 * se uma RPC de status passar a enfileirar, precisa de chave de
 * idempotência por status e handler (notificação nunca derruba a
 * transição); se alguma migration inserir
 * 'notification_enqueue_skipped', precisa expandir o CHECK junto.
 */

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");
const BASELINE = "20260714116000_normalize_safety_notification_producers.sql";
const G71 = "20260916095115_reconcile_g71_safety_status_state_machine.sql";
const AUDIT_CHECK =
  "20260917032803_fix_safety_audit_action_contract.sql";

function migrationFiles(): string[] {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort();
}

function readMigration(name: string): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, name), "utf8");
}

function allMigrations(): string {
  return migrationFiles().map(readMigration).join("\n");
}

/** Última definição (ordem de migration) de uma função public.*. */
function latestPublicDefinition(fn: string): { file: string; body: string } {
  let found: { file: string; body: string } | undefined;
  for (const file of migrationFiles()) {
    const sql = readMigration(file);
    const marker = `CREATE OR REPLACE FUNCTION public.${fn}(`;
    const start = sql.indexOf(marker);
    if (start === -1) continue;
    const end = sql.indexOf("$function$;", start);
    const altEnd = sql.indexOf("\n$$;", start);
    const close = end !== -1 ? end : altEnd;
    expect(close, `${fn} em ${file} sem fechamento`).toBeGreaterThan(start);
    found = { file, body: sql.slice(start, close) };
  }
  if (!found) throw new Error(`public.${fn} não encontrada em migrations`);
  return found;
}

const STATUS_EVENTS = [
  "safety_emergency_alert_acknowledged",
  "safety_emergency_alert_resolved",
  "safety_emergency_alert_false_alarm",
  "safety_incident_investigating",
  "safety_incident_resolved",
  "safety_incident_dismissed",
];

describe("safety status x notificação — caracterização congelada (onda 25)", () => {
  it("inventário completo: 4 triggers de auditoria + 3 de enqueue AFTER INSERT; evidence sem enqueue", () => {
    const baseline = readMigration(BASELINE);
    for (const trg of [
      "trg_audit_emergency_alert_insert",
      "trg_audit_safety_incident_insert",
      "trg_audit_ride_share_insert",
      "trg_audit_safety_evidence_insert",
      "trg_enqueue_emergency_alert_notification",
      "trg_enqueue_safety_incident_notification",
      "trg_enqueue_ride_share_notification",
    ]) {
      expect(baseline).toContain(`CREATE TRIGGER ${trg}\n  AFTER INSERT ON`);
    }
    // Evidence: auditoria sim, notificação não (decisão a declarar).
    expect(baseline).not.toContain("trg_enqueue_safety_evidence");
    // Nenhuma migration posterior redefine as funções de trigger.
    const definers = migrationFiles().filter((f) =>
      /CREATE OR REPLACE FUNCTION private\.(enqueue_safety_notification|audit_safety_insert)\(\)/.test(
        readMigration(f),
      ),
    );
    expect(definers).toEqual([BASELINE]);
  });

  it("RPCs de status (G71) auditam mas não notificam — dívida congelada", () => {
    for (const fn of [
      "update_safety_emergency_alert_status",
      "update_safety_incident_status",
    ]) {
      const latest = latestPublicDefinition(fn);
      if (latest.file === G71) {
        expect(latest.body).toContain("INSERT INTO public.safety_audit_log");
        expect(latest.body).not.toContain("enqueue_notification");
        // Repetição exata é idempotente e retorna antes da auditoria:
        // enqueue pós-auditoria nasce naturalmente deduplicado.
        expect(latest.body).toContain("IF v_");
        expect(latest.body).toContain("= p_status THEN");
      } else {
        // Redefinição futura: se notifica, exige idempotência por
        // status + handler (transição nunca cai por notificação).
        if (latest.body.includes("enqueue")) {
          expect(latest.body).toMatch(/idempot|safety:.*p_status|EXCEPTION/);
          expect(latest.body).toContain("EXCEPTION");
        }
      }
    }
    // Nenhum produtor dos 6 eventos de status em migrations.
    const all = allMigrations();
    for (const event of STATUS_EVENTS) {
      expect(all, `produtor inesperado de ${event}`).not.toContain(event);
    }
  });

  it("CHECK de auditoria é allowlist de 9 e não cabe o skip da onda 24", () => {
    const check = readMigration(AUDIT_CHECK);
    const actions = [...check.matchAll(/'([a-z_]+)',?\n/g)].map((m) => m[1]);
    expect(actions).toEqual([
      "alert_created",
      "alert_acknowledged",
      "alert_resolved",
      "alert_false_alarm",
      "incident_reported",
      "incident_status_updated",
      "evidence_uploaded",
      "share_created",
      "share_revoked",
    ]);
    expect(check).not.toContain("notification_enqueue_skipped");
    // Ratchet: quem inserir o skip numa migration expande o CHECK junto.
    for (const file of migrationFiles()) {
      const sql = readMigration(file);
      if (sql.includes("'notification_enqueue_skipped'")) {
        expect(
          sql,
          `${file} insere skip sem expandir safety_audit_log_action_check`,
        ).toContain("safety_audit_log_action_check");
      }
    }
  });
});
