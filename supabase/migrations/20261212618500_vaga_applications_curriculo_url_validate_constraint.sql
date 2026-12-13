-- Vagas onda 16: VALIDATE fail-closed da CHECK de protocolo http/https
-- da URL do curriculo da candidatura (migration
-- 20261212618000_vaga_applications_curriculo_url_protocol_check.sql —
-- aplicar ANTES desta).
-- Rodar DEPOIS da auditoria
-- (tools/supabase/audit-vaga-applications-curriculo-url-constraints.sql)
-- e da correcao das linhas apontadas. Constraint ausente ou historico
-- sujo falha nomeando a constraint, com rollback total; ja validada =
-- no-op.
DO $$
DECLARE
  c text;
  constraints text[] := ARRAY[
    'vaga_applications_curriculo_url_http'
  ];
BEGIN
  FOREACH c IN ARRAY constraints LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = c AND conrelid = 'public.vaga_applications'::regclass
    ) THEN
      RAISE EXCEPTION 'VAGA_CURRICULO_URL_VALIDATE_BLOCKED: constraint ausente: %', c;
    END IF;
    IF EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = c AND conrelid = 'public.vaga_applications'::regclass AND convalidated
    ) THEN
      CONTINUE;
    END IF;
    BEGIN
      EXECUTE format('ALTER TABLE public.vaga_applications VALIDATE CONSTRAINT %I', c);
    EXCEPTION WHEN check_violation THEN
      RAISE EXCEPTION 'VAGA_CURRICULO_URL_VALIDATE_BLOCKED: historico viola a constraint: %', c;
    END;
  END LOOP;
END $$;
