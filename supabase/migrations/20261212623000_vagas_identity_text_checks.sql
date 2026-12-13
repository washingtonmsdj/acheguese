-- Vagas onda 20: CHECKs de teto dos textos de identidade/classificacao
-- de vagas (empresa_nome / categoria / subcategoria / bairro_nome).
-- As colunas nasceram TEXT sem limite nenhum (categoria em
-- 20260416150000, bairro_nome em 20260416180000, empresa_nome e
-- subcategoria em 20260920004231) e o mapper unico ainda copiava
-- empresa_nome/categoria com String(...) cru (numero virava "123",
-- objeto "[object Object]") e subcategoria/bairro_nome com so
-- typeof string — sem trim e sem teto, string gigante persistia por
-- escrita direta na API e renderizava inteira no card/detalhe.
-- O app ja saneia na leitura e recusa na escrita
-- (vagaQuantityExpiry.sanitizeVagaRequiredText /
-- sanitizeVagaOptionalText / assertValidVagaWrite, teto 100 =
-- maxLength do nome da empresa no formulario de publicacao,
-- InfoStep); estas CHECKs fecham a porta do banco, mesmo desenho
-- das ondas 8-19.
-- NOT VALID protege a escrita nova sem travar o deploy por
-- historico sujo; a auditoria somente-leitura
-- (tools/supabase/audit-vagas-identity-text-constraints.sql) aponta
-- o legado e a migration 20261212450000 faz o VALIDATE fail-closed.

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_empresa_nome_length
  CHECK (char_length(empresa_nome) <= 100) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_categoria_length
  CHECK (categoria IS NULL OR char_length(categoria) <= 100) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_subcategoria_length
  CHECK (subcategoria IS NULL OR char_length(subcategoria) <= 100) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_bairro_nome_length
  CHECK (bairro_nome IS NULL OR char_length(bairro_nome) <= 100) NOT VALID;

COMMENT ON CONSTRAINT vagas_empresa_nome_length ON public.vagas
  IS 'Nome da empresa da vaga deve ter no maximo 100 caracteres (maxLength do formulario de publicacao).';
COMMENT ON CONSTRAINT vagas_categoria_length ON public.vagas
  IS 'Categoria da vaga, quando informada, deve ter no maximo 100 caracteres.';
COMMENT ON CONSTRAINT vagas_subcategoria_length ON public.vagas
  IS 'Subcategoria da vaga, quando informada, deve ter no maximo 100 caracteres.';
COMMENT ON CONSTRAINT vagas_bairro_nome_length ON public.vagas
  IS 'Nome do bairro da vaga, quando informado, deve ter no maximo 100 caracteres.';
