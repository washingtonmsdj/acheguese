-- Vagas onda 10: CHECK de expiracao na tabela vagas.
-- A tabela nasceu (20260416110000) sem nenhuma coerencia de expiracao:
-- expires_at <= created_at entrava por escrita direta na API e a vaga
-- nascia invisivel (a leitura publica exige expires_at > now()) com
-- status ativa, sem erro pra quem publicou. NOT VALID protege a escrita
-- nova sem travar o deploy por historico sujo; a auditoria somente-leitura
-- (tools/supabase/audit-vagas-quantity-expiry-constraints.sql) aponta o
-- legado e a migration 20261212240000 faz o VALIDATE fail-closed desta
-- constraint e da vagas_quantidade_positiva (onda 8 de classificados,
-- 20261212200000, que ate aqui nao tinha auditoria nem VALIDATE).

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_expires_at_after_created_at
  CHECK (expires_at IS NULL OR expires_at > created_at) NOT VALID;

COMMENT ON CONSTRAINT vagas_expires_at_after_created_at ON public.vagas
  IS 'Expiracao da vaga, quando informada, deve ser posterior a criacao (vaga nao nasce expirada).';
