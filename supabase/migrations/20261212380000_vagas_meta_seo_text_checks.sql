-- Vagas onda 19: CHECKs de teto dos textos de SEO (meta_title /
-- meta_description) de vagas.
-- As colunas nasceram TEXT sem limite nenhum (meta_title adicionada
-- em 20260920004231_reconcile_vagas_runtime_mvp; meta_description
-- idem) e o mapper unico copiava a string crua — sem trim (branco
-- virava titulo de compartilhamento) e sem teto (string gigante
-- persistia por escrita direta na API e era servida como
-- titulo/descricao de compartilhamento da vaga). O app ja saneia
-- na leitura e recusa na escrita (vagaQuantityExpiry
-- .sanitizeVagaOptionalText / assertValidVagaOptionalText, tetos
-- VAGA_META_TITLE_MAX_LENGTH / VAGA_META_DESCRIPTION_MAX_LENGTH);
-- estas CHECKs fecham a porta do banco, mesmo desenho das ondas
-- 8-18.
-- Tetos = os do proprio sistema: a tela de SEO do app exibe "60
-- caracteres" pro meta titulo e "160 caracteres" pra meta descricao
-- (EventsOrganizerStepSeoExtras) e o workflow de publicacao da vaga
-- gera a meta_description com slice(0, 160).
-- NOT VALID protege a escrita nova sem travar o deploy por
-- historico sujo; a auditoria somente-leitura
-- (tools/supabase/audit-vagas-meta-seo-constraints.sql) aponta o
-- legado e a migration 20261212390000 faz o VALIDATE fail-closed.

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_meta_title_length
  CHECK (meta_title IS NULL OR char_length(meta_title) <= 60) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_meta_description_length
  CHECK (meta_description IS NULL OR char_length(meta_description) <= 160) NOT VALID;

COMMENT ON CONSTRAINT vagas_meta_title_length ON public.vagas
  IS 'Meta titulo (SEO) da vaga, quando informado, deve ter no maximo 60 caracteres.';
COMMENT ON CONSTRAINT vagas_meta_description_length ON public.vagas
  IS 'Meta descricao (SEO) da vaga, quando informada, deve ter no maximo 160 caracteres.';
