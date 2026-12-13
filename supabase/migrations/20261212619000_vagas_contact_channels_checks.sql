-- Vagas onda 17: CHECKs de formato dos canais de contato da vaga
-- (application_whatsapp, application_phone, application_email).
-- As colunas nasceram sem nenhuma coerencia de contato: qualquer
-- texto valia por escrita direta na API — WhatsApp/telefone sem
-- digito suficiente pra discar, letra misturada, e-mail sem @ nem
-- dominio — e o app copiava cru nos mappers (typeof string bastava),
-- exibindo o lixo como contato da vaga. O app ja saneia na leitura e
-- recusa na escrita (vagaQuantityExpiry.sanitizeVagaContactPhone /
-- sanitizeVagaContactEmail); estas CHECKs fecham a porta do banco,
-- mesmo desenho das ondas 14-16.
-- Aproximacao SQL do contrato do app:
-- - telefone: so digitos, espacos e separadores ( ) - com + inicial
--   opcional, ate 32 caracteres; contagem de digitos 10/11 (DDD +
--   numero) ou 12/13 comecando com 55 (DDI do Brasil).
-- - e-mail: um @, dominio com ponto, sem espaco nem controle, ate
--   254 caracteres.
-- String vazia viola de proposito: ausencia honesta e NULL (a
-- auditoria aponta o legado pra limpeza manual).
-- NOT VALID protege a escrita nova sem travar o deploy por historico
-- sujo; a auditoria somente-leitura
-- (tools/supabase/audit-vagas-contact-constraints.sql) aponta o
-- legado e a migration 20261212350000 faz o VALIDATE fail-closed.

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_application_whatsapp_phone
  CHECK (
    application_whatsapp IS NULL
    OR (
      char_length(application_whatsapp) <= 32
      AND application_whatsapp ~ '^\+?[0-9 ()-]+$'
      AND (
        char_length(regexp_replace(application_whatsapp, '[^0-9]', '', 'g')) IN (10, 11)
        OR (
          char_length(regexp_replace(application_whatsapp, '[^0-9]', '', 'g')) IN (12, 13)
          AND regexp_replace(application_whatsapp, '[^0-9]', '', 'g') LIKE '55%'
        )
      )
    )
  ) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_application_phone_phone
  CHECK (
    application_phone IS NULL
    OR (
      char_length(application_phone) <= 32
      AND application_phone ~ '^\+?[0-9 ()-]+$'
      AND (
        char_length(regexp_replace(application_phone, '[^0-9]', '', 'g')) IN (10, 11)
        OR (
          char_length(regexp_replace(application_phone, '[^0-9]', '', 'g')) IN (12, 13)
          AND regexp_replace(application_phone, '[^0-9]', '', 'g') LIKE '55%'
        )
      )
    )
  ) NOT VALID;

ALTER TABLE public.vagas
  ADD CONSTRAINT vagas_application_email_format
  CHECK (
    application_email IS NULL
    OR (
      char_length(application_email) <= 254
      AND application_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      AND application_email !~ '[[:cntrl:]]'
    )
  ) NOT VALID;

COMMENT ON CONSTRAINT vagas_application_whatsapp_phone ON public.vagas
  IS 'WhatsApp de candidatura, quando informado, deve ser telefone brasileiro (DDD + numero, com ou sem 55), so digitos e separadores usuais.';
COMMENT ON CONSTRAINT vagas_application_phone_phone ON public.vagas
  IS 'Telefone de candidatura, quando informado, deve ser telefone brasileiro (DDD + numero, com ou sem 55), so digitos e separadores usuais.';
COMMENT ON CONSTRAINT vagas_application_email_format ON public.vagas
  IS 'E-mail de candidatura, quando informado, deve ter formato de e-mail (um @, dominio com ponto), sem espaco/controle, ate 254 caracteres.';
