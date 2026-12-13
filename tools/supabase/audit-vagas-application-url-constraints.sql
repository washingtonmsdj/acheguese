-- Auditoria SOMENTE-LEITURA do historico de vagas antes do VALIDATE
-- (migration 20261212290000). Uma linha por constraint: quantas linhas
-- violam e ate 5 ids de exemplo. Os predicados sao a negacao exata de
-- cada CHECK da migration 20261212280000. Nao altera nada: corrigir ou
-- limpar (NULL) URL legada de vaga e decisao de dados do admin/dono.
SELECT 'vagas_application_url_http' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE application_url IS NOT NULL AND NOT (char_length(application_url) <= 2048 AND application_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$') LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE application_url IS NOT NULL AND NOT (char_length(application_url) <= 2048 AND application_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$')
UNION ALL
SELECT 'vagas_contato_url_http',
       count(*),
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE contato_url IS NOT NULL AND NOT (char_length(contato_url) <= 2048 AND contato_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$') LIMIT 5) e)
FROM public.vagas WHERE contato_url IS NOT NULL AND NOT (char_length(contato_url) <= 2048 AND contato_url ~* '^https?://[^[:space:][:cntrl:]/?#@]+(:[0-9]+)?([/?#][^[:space:][:cntrl:]]*)?$');
