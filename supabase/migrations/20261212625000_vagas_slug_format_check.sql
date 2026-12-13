-- Vagas onda 21: CHECK de formato/teto do slug de vagas.
-- A coluna nasceu TEXT UNIQUE NOT NULL em 20260416180000 (legado
-- preenchido com gen_random_uuid()::text) sem nenhuma CHECK de
-- formato, e o mapper unico era o ultimo campo copiado com
-- String(...) cru — numero virava "123", objeto "[object Object]",
-- e maiuscula, espaco, acento e string gigante persistiam por
-- escrita direta e viravam a URL canonica da vaga
-- (/vagas/:uf/:cidade/:slug). O app ja saneia na leitura e recusa
-- na escrita (vagaQuantityExpiry.sanitizeVagaSlug /
-- assertValidVagaSlug / VagasService.generateSlug): formato
-- [a-z0-9] minusculo separado por hifens simples, sem hifen nas
-- pontas; teto 230 = a maior saida legitima do gerador (titulo
-- 120 + "-" + empresa 100 + "-" + timestamp base36 de 8). Esta
-- CHECK fecha a porta do banco, mesmo desenho das ondas 8-20.
-- NOT VALID protege a escrita nova sem travar o deploy por
-- historico sujo; a auditoria somente-leitura
-- (tools/supabase/audit-vagas-slug-constraints.sql) aponta o
-- legado e a migration 20261212470000 faz o VALIDATE fail-closed.

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_slug_format
  CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 230) NOT VALID;

COMMENT ON CONSTRAINT vagas_slug_format ON public.vagas
  IS 'Slug da vaga: apenas letras minusculas, numeros e hifens simples (sem hifen nas pontas), no maximo 230 caracteres — formato e teto do gerador de slug do app.';
