-- Vagas onda 15: CHECKs de protocolo http/https das URLs de imagem
-- (logo da empresa e imagem de compartilhamento) na tabela vagas.
-- As colunas nasceram (20260920004231) sem nenhuma coerencia de URL:
-- empresa_logo_url/og_image_url aceitavam qualquer texto por escrita
-- direta na API — esquema nao-http ("data:", "javascript:"), URL com
-- credencial embutida, texto sem esquema e lixo com espaco/controle
-- ficavam persistidos e eram servidos como <img src> no card/detalhe
-- publico e como imagem de compartilhamento (og:image) da vaga. O app
-- ja saneia na leitura e recusa na escrita
-- (vagaQuantityExpiry.sanitizeVagaHttpUrl / assertValidVagaImageUrl);
-- estas CHECKs fecham a porta do banco, mesmo desenho da onda 14.
-- Aproximacao SQL do contrato do app: URL absoluta http/https, host
-- presente sem "@" (sem credencial), porta numerica opcional, restante
-- sem espaco nem caractere de controle, ate 2048 caracteres. String
-- vazia viola de proposito: ausencia honesta e NULL (a auditoria aponta
-- o legado pra limpeza manual).
-- NOT VALID protege a escrita nova sem travar o deploy por historico
-- sujo; a auditoria somente-leitura
-- (tools/supabase/audit-vagas-image-url-constraints.sql) aponta o
-- legado e a migration 20261212310000 faz o VALIDATE fail-closed.

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_empresa_logo_url_http
  CHECK (
    empresa_logo_url IS NULL
    OR (
      char_length(empresa_logo_url) <= 2048
      AND empresa_logo_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$'
    )
  ) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_og_image_url_http
  CHECK (
    og_image_url IS NULL
    OR (
      char_length(og_image_url) <= 2048
      AND og_image_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$'
    )
  ) NOT VALID;

COMMENT ON CONSTRAINT vagas_empresa_logo_url_http ON public.vagas
  IS 'Logo da empresa da vaga, quando informada, deve ser URL absoluta http/https, sem credencial, sem espaco/controle, ate 2048 caracteres.';
COMMENT ON CONSTRAINT vagas_og_image_url_http ON public.vagas
  IS 'Imagem de compartilhamento da vaga, quando informada, deve ser URL absoluta http/https, sem credencial, sem espaco/controle, ate 2048 caracteres.';
