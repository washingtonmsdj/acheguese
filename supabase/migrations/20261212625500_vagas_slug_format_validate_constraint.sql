-- Vagas onda 21: VALIDATE fail-closed da CHECK de formato/teto do
-- slug de vagas (migration 20261212625000_vagas_slug_format_check.sql
-- — aplicar ANTES desta).
-- Rodar DEPOIS da auditoria
-- (tools/supabase/audit-vagas-slug-constraints.sql) e da correcao
-- das linhas apontadas. Constraint ausente ou historico sujo falha
-- nomeando a constraint, com rollback total; ja validada = no-op.
DO $$
DECLARE
  item record;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('vagas_slug_format', 'vagas')
    ) AS t(conname, tbl)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = item.conname
        AND conrelid = ('public.' || item.tbl)::regclass
    ) THEN
      RAISE EXCEPTION 'VAGA_SLUG_VALIDATE_BLOCKED: constraint ausente: %', item.conname;
    END IF;
    IF EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = item.conname
        AND conrelid = ('public.' || item.tbl)::regclass
        AND convalidated
    ) THEN
      CONTINUE;
    END IF;
    BEGIN
      EXECUTE format('ALTER TABLE public.%I VALIDATE CONSTRAINT %I', item.tbl, item.conname);
    EXCEPTION WHEN check_violation THEN
      RAISE EXCEPTION 'VAGA_SLUG_VALIDATE_BLOCKED: historico viola a constraint: %', item.conname;
    END;
  END LOOP;
END $$;
