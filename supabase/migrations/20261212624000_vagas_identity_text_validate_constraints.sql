-- Vagas onda 20: VALIDATE fail-closed das CHECKs de teto dos textos
-- de identidade/classificacao de vagas (migration
-- 20261212623000_vagas_identity_text_checks.sql — aplicar ANTES
-- desta).
-- Rodar DEPOIS da auditoria
-- (tools/supabase/audit-vagas-identity-text-constraints.sql) e da
-- correcao das linhas apontadas. Constraint ausente ou historico
-- sujo falha nomeando a constraint, com rollback total; ja
-- validada = no-op.
DO $$
DECLARE
  item record;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('vagas_empresa_nome_length', 'vagas'),
      ('vagas_categoria_length', 'vagas'),
      ('vagas_subcategoria_length', 'vagas'),
      ('vagas_bairro_nome_length', 'vagas')
    ) AS t(conname, tbl)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = item.conname
        AND conrelid = ('public.' || item.tbl)::regclass
    ) THEN
      RAISE EXCEPTION 'VAGA_IDENTITY_TEXT_VALIDATE_BLOCKED: constraint ausente: %', item.conname;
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
      RAISE EXCEPTION 'VAGA_IDENTITY_TEXT_VALIDATE_BLOCKED: historico viola a constraint: %', item.conname;
    END;
  END LOOP;
END $$;
