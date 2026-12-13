-- Vagas onda 16: CHECK de protocolo http/https da URL do curriculo
-- da candidatura na tabela vaga_applications.
-- A coluna nasceu (20260526023000) sem nenhuma coerencia de URL:
-- curriculo_url aceitava qualquer texto por escrita direta na API —
-- esquema nao-http ("javascript:", "data:"), URL com credencial
-- embutida, texto sem esquema e lixo com espaco/controle ficavam
-- persistidos e eram servidos a empresa dona da vaga como link
-- clicavel do curriculo. O app ja saneia na leitura e recusa na
-- escrita (vagaQuantityExpiry.sanitizeVagaHttpUrl /
-- assertValidVagaCurriculoUrl); esta CHECK fecha a porta do banco,
-- mesmo desenho das ondas 14/15.
-- Aproximacao SQL do contrato do app: URL absoluta http/https, host
-- presente sem "@" (sem credencial), porta numerica opcional, restante
-- sem espaco nem caractere de controle, ate 2048 caracteres. String
-- vazia viola de proposito: ausencia honesta e NULL (a auditoria aponta
-- o legado pra limpeza manual).
-- NOT VALID protege a escrita nova sem travar o deploy por historico
-- sujo; a auditoria somente-leitura
-- (tools/supabase/audit-vaga-applications-curriculo-url-constraints.sql)
-- aponta o legado e a migration 20261212330000 faz o VALIDATE
-- fail-closed.

ALTER TABLE public.vaga_applications
  ADD CONSTRAINT vaga_applications_curriculo_url_http
  CHECK (
    curriculo_url IS NULL
    OR (
      char_length(curriculo_url) <= 2048
      AND curriculo_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$'
    )
  ) NOT VALID;

COMMENT ON CONSTRAINT vaga_applications_curriculo_url_http ON public.vaga_applications
  IS 'Link do curriculo da candidatura, quando informado, deve ser URL absoluta http/https, sem credencial, sem espaco/controle, ate 2048 caracteres.';
