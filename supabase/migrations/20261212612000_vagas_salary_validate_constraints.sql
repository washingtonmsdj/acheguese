-- Vagas onda 9 + fusao onda 12: VALIDATE fail-closed da CHECK de
-- salario_texto (20261212210000). Valores/faixa/modo tem VALIDATE proprio
-- na 20261212250000 sobre o conjunto unico da 20261212200000.
-- Rodar DEPOIS da auditoria (tools/supabase/audit-vagas-salary-constraints.sql)
-- e da correcao das linhas apontadas. Constraint ausente ou historico sujo
-- falha nomeando a constraint, com rollback total; ja validada = no-op.
DO $$
DECLARE
  c text;
  constraints text[] := ARRAY[
    'vagas_salario_texto_nonblank'
  ];
BEGIN
  FOREACH c IN ARRAY constraints LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = c AND conrelid = 'public.vagas'::regclass
    ) THEN
      RAISE EXCEPTION 'VAGAS_SALARY_VALIDATE_BLOCKED: constraint ausente: %', c;
    END IF;
    IF EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = c AND conrelid = 'public.vagas'::regclass AND convalidated
    ) THEN
      CONTINUE;
    END IF;
    BEGIN
      EXECUTE format('ALTER TABLE public.vagas VALIDATE CONSTRAINT %I', c);
    EXCEPTION WHEN check_violation THEN
      RAISE EXCEPTION 'VAGAS_SALARY_VALIDATE_BLOCKED: historico viola a constraint: %', c;
    END;
  END LOOP;
END $$;
