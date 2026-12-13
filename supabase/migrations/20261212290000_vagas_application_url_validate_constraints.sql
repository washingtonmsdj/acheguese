-- Vagas onda 14: VALIDATE fail-closed das CHECKs de protocolo http/https
-- das URLs de candidatura/contato (migration
-- 20261212280000_vagas_application_url_protocol_checks.sql — aplicar
-- ANTES desta).
-- Rodar DEPOIS da auditoria
-- (tools/supabase/audit-vagas-application-url-constraints.sql) e da
-- correcao das linhas apontadas. Constraint ausente ou historico sujo
-- falha nomeando a constraint, com rollback total; ja validada = no-op.
DO $$
DECLARE
  c text;
  constraints text[] := ARRAY[
    'vagas_application_url_http',
    'vagas_contato_url_http'
  ];
BEGIN
  FOREACH c IN ARRAY constraints LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = c AND conrelid = 'public.vagas'::regclass
    ) THEN
      RAISE EXCEPTION 'VAGAS_APPLICATION_URL_VALIDATE_BLOCKED: constraint ausente: %', c;
    END IF;
    IF EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = c AND conrelid = 'public.vagas'::regclass AND convalidated
    ) THEN
      CONTINUE;
    END IF;
    BEGIN
      EXECUTE format('ALTER TABLE public.vagas VALIDATE CONSTRAINT %I', c);
    EXCEPTION WHEN check_violation THEN
      RAISE EXCEPTION 'VAGAS_APPLICATION_URL_VALIDATE_BLOCKED: historico viola a constraint: %', c;
    END;
  END LOOP;
END $$;
