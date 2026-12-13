-- Vagas onda 18: CHECKs de teto dos textos livres e de contadores
-- >= 0 de vagas/candidaturas.
-- As colunas de texto nasceram TEXT sem limite nenhum (titulo e
-- descricao em 20260416110000; resumo, jornada_descricao e
-- application_instructions idem) e os contadores view_count /
-- application_count (20260416180000) e share_count (20260920004231)
-- nasceram INTEGER DEFAULT 0 sem CHECK — escrita direta na API
-- gravava titulo/descricao gigantes e contador negativo, e o app
-- copiava o texto cru nos mappers (String(...) sem trim nem teto) e
-- exibia o lixo no card, no detalhe e no admin. O app ja saneia na
-- leitura e recusa na escrita (vagaQuantityExpiry.sanitizeVagaRequiredText
-- / sanitizeVagaOptionalText / asserts; contadores ja saneavam na
-- leitura via countOr); estas CHECKs fecham a porta do banco, mesmo
-- desenho das ondas 8-17.
-- Tetos = os do proprio sistema: titulo 120 e descricao 3000
-- (JOB_FORM_LIMITS do formulario), resumo 200 (tipo documenta
-- 150-200 chars; o workflow gera <= 180), jornada/instrucoes/
-- mensagem/resposta 1000 (teto do outro texto livre do modulo).
-- NOT VALID protege a escrita nova sem travar o deploy por historico
-- sujo; a auditoria somente-leitura
-- (tools/supabase/audit-vagas-text-counter-constraints.sql) aponta o
-- legado e a migration 20261212370000 faz o VALIDATE fail-closed.

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_titulo_length
  CHECK (char_length(titulo) <= 120) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_descricao_length
  CHECK (char_length(descricao) <= 3000) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_resumo_length
  CHECK (resumo IS NULL OR char_length(resumo) <= 200) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_jornada_descricao_length
  CHECK (jornada_descricao IS NULL OR char_length(jornada_descricao) <= 1000) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_application_instructions_length
  CHECK (application_instructions IS NULL OR char_length(application_instructions) <= 1000) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_view_count_nonnegative
  CHECK (view_count IS NULL OR view_count >= 0) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_application_count_nonnegative
  CHECK (application_count IS NULL OR application_count >= 0) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_share_count_nonnegative
  CHECK (share_count IS NULL OR share_count >= 0) NOT VALID;

ALTER TABLE public.vaga_applications
  ADD CONSTRAINT vaga_applications_mensagem_length
  CHECK (mensagem IS NULL OR char_length(mensagem) <= 1000) NOT VALID;

ALTER TABLE public.vaga_applications
  ADD CONSTRAINT vaga_applications_resposta_empresa_length
  CHECK (resposta_empresa IS NULL OR char_length(resposta_empresa) <= 1000) NOT VALID;

COMMENT ON CONSTRAINT vagas_titulo_length ON public.vagas
  IS 'Titulo da vaga deve ter no maximo 120 caracteres (JOB_FORM_LIMITS.MAX_TITLE).';
COMMENT ON CONSTRAINT vagas_descricao_length ON public.vagas
  IS 'Descricao da vaga deve ter no maximo 3000 caracteres (JOB_FORM_LIMITS.MAX_DESCRIPTION).';
COMMENT ON CONSTRAINT vagas_resumo_length ON public.vagas
  IS 'Resumo da vaga, quando informado, deve ter no maximo 200 caracteres.';
COMMENT ON CONSTRAINT vagas_jornada_descricao_length ON public.vagas
  IS 'Descricao da jornada, quando informada, deve ter no maximo 1000 caracteres.';
COMMENT ON CONSTRAINT vagas_application_instructions_length ON public.vagas
  IS 'Instrucoes de candidatura, quando informadas, devem ter no maximo 1000 caracteres.';
COMMENT ON CONSTRAINT vagas_view_count_nonnegative ON public.vagas
  IS 'Contador de visualizacoes da vaga nao pode ser negativo.';
COMMENT ON CONSTRAINT vagas_application_count_nonnegative ON public.vagas
  IS 'Contador de candidaturas da vaga nao pode ser negativo.';
COMMENT ON CONSTRAINT vagas_share_count_nonnegative ON public.vagas
  IS 'Contador de compartilhamentos da vaga nao pode ser negativo.';
COMMENT ON CONSTRAINT vaga_applications_mensagem_length ON public.vaga_applications
  IS 'Mensagem da candidatura, quando informada, deve ter no maximo 1000 caracteres.';
COMMENT ON CONSTRAINT vaga_applications_resposta_empresa_length ON public.vaga_applications
  IS 'Resposta da empresa na candidatura, quando informada, deve ter no maximo 1000 caracteres.';
