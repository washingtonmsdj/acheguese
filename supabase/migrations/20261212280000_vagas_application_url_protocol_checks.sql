-- Vagas onda 14: CHECKs de protocolo http/https das URLs de candidatura
-- e contato na tabela vagas.
-- A tabela nasceu (20260416110000) sem nenhuma coerencia de URL:
-- application_url/contato_url aceitavam qualquer texto por escrita
-- direta na API — esquema nao-http ("javascript:", "data:"), URL com
-- credencial embutida, texto sem esquema e lixo com espaco/controle
-- ficavam persistidos e eram exibidos como link. O app ja saneia na
-- leitura e recusa na escrita (vagaQuantityExpiry.sanitizeVagaHttpUrl /
-- assertValidVagaApplicationUrl); estas CHECKs fecham a porta do banco.
-- Aproximacao SQL do contrato do app: URL absoluta http/https, host
-- presente sem "@" (sem credencial), porta numerica opcional, restante
-- sem espaco nem caractere de controle, ate 2048 caracteres. String
-- vazia viola de proposito: ausencia honesta e NULL (a auditoria aponta
-- o legado pra limpeza manual).
-- NOT VALID protege a escrita nova sem travar o deploy por historico
-- sujo; a auditoria somente-leitura
-- (tools/supabase/audit-vagas-application-url-constraints.sql) aponta o
-- legado e a migration 20261212290000 faz o VALIDATE fail-closed.

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_application_url_http
  CHECK (
    application_url IS NULL
    OR (
      char_length(application_url) <= 2048
      AND application_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$'
    )
  ) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_contato_url_http
  CHECK (
    contato_url IS NULL
    OR (
      char_length(contato_url) <= 2048
      AND contato_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$'
    )
  ) NOT VALID;

COMMENT ON CONSTRAINT vagas_application_url_http ON public.vagas
  IS 'URL de candidatura, quando informada, deve ser absoluta http/https, sem credencial, sem espaco/controle, ate 2048 caracteres.';
COMMENT ON CONSTRAINT vagas_contato_url_http ON public.vagas
  IS 'URL de contato legada, quando informada, deve ser absoluta http/https, sem credencial, sem espaco/controle, ate 2048 caracteres.';
