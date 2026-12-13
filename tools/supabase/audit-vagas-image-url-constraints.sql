-- Auditoria SOMENTE-LEITURA do historico de vagas antes do VALIDATE
-- (migration 20261212310000). Uma linha por constraint: quantas linhas
-- violam e ate 5 ids de exemplo. Os predicados sao a negacao exata de
-- cada CHECK da migration 20261212300000. Nao altera nada: corrigir ou
-- limpar (NULL) URL de imagem legada de vaga e decisao de dados do
-- admin/dono.
SELECT 'vagas_empresa_logo_url_http' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE empresa_logo_url IS NOT NULL AND NOT (char_length(empresa_logo_url) <= 2048 AND empresa_logo_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$') LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE empresa_logo_url IS NOT NULL AND NOT (char_length(empresa_logo_url) <= 2048 AND empresa_logo_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$')
UNION ALL
SELECT 'vagas_og_image_url_http',
       count(*),
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE og_image_url IS NOT NULL AND NOT (char_length(og_image_url) <= 2048 AND og_image_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$') LIMIT 5) e)
FROM public.vagas WHERE og_image_url IS NOT NULL AND NOT (char_length(og_image_url) <= 2048 AND og_image_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$');
