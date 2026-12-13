import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

const migration = read(
  "supabase/migrations/20261212661000_driver_document_verification_gate.sql",
);
const moderationService = read(
  "src/core/mobility/services/DriverModerationEventsService.ts",
);

const reviewFn = migration.slice(
  migration.indexOf("CREATE OR REPLACE FUNCTION public.review_profile_verification"),
  migration.indexOf("CREATE OR REPLACE FUNCTION public.append_driver_moderation_event"),
);
const appendFn = migration.slice(
  migration.indexOf("CREATE OR REPLACE FUNCTION public.append_driver_moderation_event"),
);

describe("driver document verification gate (motoboy onda 3)", () => {
  it("document approval requires the document attached under the canonical contract", () => {
    expect(reviewFn).toContain("v_row.verification_type = 'document'");
    expect(reviewFn).toContain("v_row.document_url IS NULL");
    expect(reviewFn).toContain(
      "'storage://verification-documents/' || v_row.profile_id::TEXT || '/%'",
    );
    expect(reviewFn).toContain("profile_verification_document_required");
    // A trava acontece antes de gravar a decisao
    expect(reviewFn.indexOf("profile_verification_document_required")).toBeLessThan(
      reviewFn.indexOf("UPDATE public.verification"),
    );
    // Grant preservado: review segue service_role only
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.review_profile_verification(UUID, UUID, TEXT, TEXT)\n  TO service_role;",
    );
  });

  it("driver approval requires valid identity and an approved document verification", () => {
    // Identidade validada pelo validador unico da onda 2
    expect(appendFn).toContain("private.mobility_driver_identity_error(");
    expect(appendFn).toContain("driver_identity_invalid");
    // Documento aprovado no agregado canonico, com anexo do proprio perfil
    expect(appendFn).toContain("verification.verification_type = 'document'");
    expect(appendFn).toContain("verification.status = 'approved'");
    expect(appendFn).toContain("verification.document_url IS NOT NULL");
    expect(appendFn).toContain(
      "'storage://verification-documents/' || p_driver_profile_id::text || '/%'",
    );
    expect(appendFn).toContain("driver_documents_not_verified");
    // O portao vem antes de registrar o evento de aprovacao
    expect(appendFn.indexOf("driver_documents_not_verified")).toBeLessThan(
      appendFn.indexOf("INSERT INTO public.driver_moderation_events"),
    );
  });

  it("approval and rejection sync the driver_data operational projection", () => {
    const insertAt = appendFn.indexOf("INSERT INTO public.driver_moderation_events");
    const approvedSync = appendFn.indexOf("SET is_verified = true,");
    const rejectedSync = appendFn.indexOf("SET is_verified = false,");
    // Sync acontece depois do evento, na mesma transacao
    expect(approvedSync).toBeGreaterThan(insertAt);
    expect(rejectedSync).toBeGreaterThan(insertAt);
    expect(appendFn).toContain("documents_verified = true,");
    expect(appendFn).toContain(
      "documents_verified_at = pg_catalog.clock_timestamp()",
    );
    expect(appendFn).toContain("documents_verified = false,");
    expect(appendFn).toContain("documents_verified_at = NULL");
    // Grants do G28 preservados (modulo pausado, nada reaberto)
    expect(appendFn).toContain(
      "GRANT EXECUTE ON FUNCTION public.append_driver_moderation_event(",
    );
    expect(appendFn).toContain("TO authenticated, service_role;");
  });

  it("client surfaces the new gate errors in PT instead of raw codes", () => {
    expect(moderationService).toContain("driver_documents_not_verified");
    expect(moderationService).toContain("driver_identity_invalid");
    expect(moderationService).toContain(
      "Documentos do motorista ainda não foram verificados",
    );
    expect(moderationService).toContain("moderationErrorMessage(error)");
  });
});
