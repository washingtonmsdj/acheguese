-- Vagas onda 11: VALIDATE fail-closed das CHECKs salariais de modo/faixa
-- da onda 8 de classificados (migration 20261212610000_vagas_salary_mode_range_checks.sql
-- — aplicar ANTES desta; a quarta CHECK daquela migration,
-- vagas_quantidade_positiva, ja foi validada na onda 10, migration
-- 20261212240000).
-- Rodar DEPOIS da auditoria
-- (tools/supabase/audit-vagas-salary-mode-constraints.sql) e da correcao
-- das linhas apontadas. Constraint ausente ou historico sujo falha
-- nomeando a constraint, com rollback total; ja validada = no-op.
-- Nota: as CHECKs salariais proprias da lane de vagas (onda 9, migrations
-- 20261212210000/220000) sao um conjunto separado, com ciclo proprio ja
-- fechado — esta migration valida somente o conjunto de classificados,
-- sem duplicar regra.
DO $$
DECLARE
  c text;
  constraints text[] := ARRAY[
    'vagas_salario_valores_validos',
    'vagas_salario_faixa_coerente',
    'vagas_salario_modo_coerente'
  ];
BEGIN
  FOREACH c IN ARRAY constraints LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = c AND conrelid = 'public.vagas'::regclass
    ) THEN
      RAISE EXCEPTION 'VAGAS_SALARY_MODE_VALIDATE_BLOCKED: constraint ausente: %', c;
    END IF;
    IF EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = c AND conrelid = 'public.vagas'::regclass AND convalidated
    ) THEN
      CONTINUE;
    END IF;
    BEGIN
      EXECUTE format('ALTER TABLE public.vagas VALIDATE CONSTRAINT %I', c);
    EXCEPTION WHEN check_violation THEN
      RAISE EXCEPTION 'VAGAS_SALARY_MODE_VALIDATE_BLOCKED: historico viola a constraint: %', c;
    END;
  END LOOP;
END $$;
