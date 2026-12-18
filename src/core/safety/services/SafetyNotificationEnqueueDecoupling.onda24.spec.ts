import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Onda 24 (Comunidade B) — ratchet do acoplamento enqueue x alerta.
 *
 * Caracterização congelada (HEAD efaa193e7): a confirmação in-app do
 * alerta de emergência nasce numa trigger AFTER INSERT sem handler;
 * falha do enqueue faz rollback do próprio `emergency_alerts`, e
 * perfil sem `user_id` pula em silêncio (onda 23, achado 4). O mesmo
 * vale para a trigger de auditoria, que dispara antes (ordem
 * alfabética) — corrigir só o enqueue não desacopla o alerta.
 *
 * Este spec NÃO exige a correção hoje (ela é migration, fora do lote
 * pós-#660 e independente da decisão D1/safety-transactional). Ele
 * congela a dívida conhecida e impõe o contrato a qualquer
 * redefinição futura das duas funções: handler que registra o skip
 * em `safety_audit_log`, avisa via RAISE WARNING se nem o registro
 * couber, e devolve NEW sem re-levantar — nunca fail-open silencioso
 * nem rollback do fato de domínio.
 */

const BASELINE = "20260714116000_normalize_safety_notification_producers.sql";
const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");

function migrationFiles(): string[] {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort();
}

function readMigration(name: string): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, name), "utf8");
}

/** Última definição (ordem de migration) de uma função private.*. */
function latestDefinition(fn: string): { file: string; body: string } {
  let found: { file: string; body: string } | undefined;
  for (const file of migrationFiles()) {
    const sql = readMigration(file);
    const marker = `CREATE OR REPLACE FUNCTION private.${fn}()`;
    const start = sql.indexOf(marker);
    if (start === -1) continue;
    const end = sql.indexOf("\n$$;", start);
    expect(end, `${fn} em ${file} sem fechamento $$;`).toBeGreaterThan(start);
    found = { file, body: sql.slice(start, end) };
  }
  if (!found) throw new Error(`private.${fn} não encontrada em migrations`);
  return found;
}

describe("safety enqueue x alerta — caracterização congelada (onda 24)", () => {
  const baseline = readMigration(BASELINE);

  it("inventário: 2 triggers AFTER INSERT de efeito colateral + 1 guard BEFORE intencional", () => {
    expect(baseline).toContain(
      "CREATE TRIGGER trg_audit_emergency_alert_insert\n  AFTER INSERT ON public.emergency_alerts",
    );
    expect(baseline).toContain(
      "CREATE TRIGGER trg_enqueue_emergency_alert_notification\n  AFTER INSERT ON public.emergency_alerts",
    );
    // Rate limit é BEFORE de propósito: bloquear é a função dele,
    // não dívida de acoplamento.
    expect(baseline).toContain(
      "CREATE TRIGGER trg_guard_emergency_alert_rate_limit\n  BEFORE INSERT ON public.emergency_alerts",
    );
  });

  it("urgent segue com 1 produtor e orçamento comum (max_attempts=5)", () => {
    const enqueue = latestDefinition("enqueue_safety_notification");
    expect(enqueue.body.match(/v_priority := 'urgent'/g)).toHaveLength(1);
    expect(enqueue.body).toContain("'safety_emergency_alert_created'");
    expect(enqueue.body).toContain("5::SMALLINT");
    // Category não é antecipada aqui: 'system' até a decisão ⭐ B.
    expect(enqueue.body).toContain("'system',");
  });

  it("skip futuro cabe nos CHECKs atuais de safety_audit_log", () => {
    expect(baseline).toContain("action ~ '^[a-z0-9_:-]{1,80}$'");
    expect("notification_enqueue_skipped").toMatch(/^[a-z0-9_:-]{1,80}$/);
    expect(baseline).toContain(
      "entity_type IN ('alert', 'incident', 'share', 'evidence')",
    );
  });
});

describe("safety enqueue x alerta — contrato de qualquer redefinição", () => {
  it("enqueue_safety_notification: ou é o baseline sem handler, ou desacopla com registro", () => {
    const { file, body } = latestDefinition("enqueue_safety_notification");
    if (file === BASELINE) {
      // Dívida conhecida e congelada: sem handler, skip silencioso.
      expect(body).not.toContain("EXCEPTION WHEN");
      expect(body).toContain("IF v_recipient_user_id IS NOT NULL THEN");
      return;
    }
    // Correção promovida: tem de cumprir o contrato inteiro.
    expect(body).toContain("EXCEPTION WHEN OTHERS THEN");
    expect(body).toContain("'notification_enqueue_skipped'");
    expect(body).toContain("INSERT INTO public.safety_audit_log");
    expect(body).toContain("RAISE WARNING");
    // Perfil sem user_id também registra, não some.
    expect(body).toContain("'recipient_without_user_id'");
    expect(body.trimEnd()).toMatch(/RETURN NEW;\s*END$/);
  });

  it("audit_safety_insert: ou é o baseline sem handler, ou não derruba o fato de domínio", () => {
    const { file, body } = latestDefinition("audit_safety_insert");
    if (file === BASELINE) {
      expect(body).not.toContain("EXCEPTION WHEN");
      return;
    }
    expect(body).toContain("EXCEPTION WHEN OTHERS THEN");
    expect(body).toContain("RAISE WARNING");
    expect(body.trimEnd()).toMatch(/RETURN NEW;\s*END$/);
  });

  it("nenhum produtor safety novo sem passar pelo contrato acima", () => {
    const definers = migrationFiles().filter((file) =>
      readMigration(file).includes(
        "CREATE OR REPLACE FUNCTION private.enqueue_safety_notification()",
      ),
    );
    // 1 = só o baseline; >1 = correção, já cobrada no teste anterior.
    expect(definers.length).toBeGreaterThanOrEqual(1);
    expect(definers[0]).toBe(BASELINE);
  });
});
