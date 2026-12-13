-- Vagas onda 18: VALIDATE fail-closed das CHECKs de teto de texto e
-- de contadores de vagas/candidaturas (migration
-- 20261212621000_vagas_text_counter_checks.sql — aplicar ANTES
-- desta).
-- Rodar DEPOIS da auditoria
-- (tools/supabase/audit-vagas-text-counter-constraints.sql) e da
-- correcao das linhas apontadas. Constraint ausente ou historico
-- sujo falha nomeando a constraint, com rollback total; ja
-- validada = no-op.
DO $$
DECLARE
  item record;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('vagas_titulo_length', 'vagas'),
      ('vagas_descricao_length', 'vagas'),
      ('vagas_resumo_length', 'vagas'),
      ('vagas_jornada_descricao_length', 'vagas'),
      ('vagas_application_instructions_length', 'vagas'),
      ('vagas_view_count_nonnegative', 'vagas'),
      ('vagas_application_count_nonnegative', 'vagas'),
      ('vagas_share_count_nonnegative', 'vagas'),
      ('vaga_applications_mensagem_length', 'vaga_applications'),
      ('vaga_applications_resposta_empresa_length', 'vaga_applications')
    ) AS t(conname, tbl)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = item.conname
        AND conrelid = ('public.' || item.tbl)::regclass
    ) THEN
      RAISE EXCEPTION 'VAGA_TEXT_COUNTER_VALIDATE_BLOCKED: constraint ausente: %', item.conname;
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
      RAISE EXCEPTION 'VAGA_TEXT_COUNTER_VALIDATE_BLOCKED: historico viola a constraint: %', item.conname;
    END;
  END LOOP;
END $$;
