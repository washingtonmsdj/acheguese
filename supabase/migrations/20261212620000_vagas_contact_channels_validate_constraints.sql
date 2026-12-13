-- Vagas onda 17: VALIDATE fail-closed das CHECKs de formato dos
-- canais de contato da vaga (migration
-- 20261212619000_vagas_contact_channels_checks.sql — aplicar ANTES
-- desta).
-- Rodar DEPOIS da auditoria
-- (tools/supabase/audit-vagas-contact-constraints.sql) e da correcao
-- das linhas apontadas. Constraint ausente ou historico sujo falha
-- nomeando a constraint, com rollback total; ja validada = no-op.
DO $$
DECLARE
  c text;
  constraints text[] := ARRAY[
    'vagas_application_whatsapp_phone',
    'vagas_application_phone_phone',
    'vagas_application_email_format'
  ];
BEGIN
  FOREACH c IN ARRAY constraints LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = c AND conrelid = 'public.vagas'::regclass
    ) THEN
      RAISE EXCEPTION 'VAGA_CONTACT_VALIDATE_BLOCKED: constraint ausente: %', c;
    END IF;
    IF EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = c AND conrelid = 'public.vagas'::regclass AND convalidated
    ) THEN
      CONTINUE;
    END IF;
    BEGIN
      EXECUTE format('ALTER TABLE public.vagas VALIDATE CONSTRAINT %I', c);
    EXCEPTION WHEN check_violation THEN
      RAISE EXCEPTION 'VAGA_CONTACT_VALIDATE_BLOCKED: historico viola a constraint: %', c;
    END;
  END LOOP;
END $$;
