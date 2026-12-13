-- Auditoria SOMENTE-LEITURA do historico de vagas/candidaturas antes
-- do VALIDATE (migration 20261212370000). Uma linha por constraint:
-- quantas linhas violam e ate 5 ids de exemplo. Cada predicado e a
-- negacao exata da CHECK correspondente da migration 20261212360000.
-- Nao altera nada: encurtar o texto legado e zerar/corrigir o
-- contador negativo e decisao de dados do admin/dono.
SELECT 'vagas_titulo_length' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE char_length(titulo) > 120 LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE char_length(titulo) > 120;
SELECT 'vagas_descricao_length' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE char_length(descricao) > 3000 LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE char_length(descricao) > 3000;
SELECT 'vagas_resumo_length' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE resumo IS NOT NULL AND char_length(resumo) > 200 LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE resumo IS NOT NULL AND char_length(resumo) > 200;
SELECT 'vagas_jornada_descricao_length' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE jornada_descricao IS NOT NULL AND char_length(jornada_descricao) > 1000 LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE jornada_descricao IS NOT NULL AND char_length(jornada_descricao) > 1000;
SELECT 'vagas_application_instructions_length' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE application_instructions IS NOT NULL AND char_length(application_instructions) > 1000 LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE application_instructions IS NOT NULL AND char_length(application_instructions) > 1000;
SELECT 'vagas_view_count_nonnegative' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE view_count IS NOT NULL AND NOT (view_count >= 0) LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE view_count IS NOT NULL AND NOT (view_count >= 0);
SELECT 'vagas_application_count_nonnegative' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE application_count IS NOT NULL AND NOT (application_count >= 0) LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE application_count IS NOT NULL AND NOT (application_count >= 0);
SELECT 'vagas_share_count_nonnegative' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE share_count IS NOT NULL AND NOT (share_count >= 0) LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE share_count IS NOT NULL AND NOT (share_count >= 0);
SELECT 'vaga_applications_mensagem_length' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vaga_applications WHERE mensagem IS NOT NULL AND char_length(mensagem) > 1000 LIMIT 5) e) AS sample_ids
FROM public.vaga_applications WHERE mensagem IS NOT NULL AND char_length(mensagem) > 1000;
SELECT 'vaga_applications_resposta_empresa_length' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vaga_applications WHERE resposta_empresa IS NOT NULL AND char_length(resposta_empresa) > 1000 LIMIT 5) e) AS sample_ids
FROM public.vaga_applications WHERE resposta_empresa IS NOT NULL AND char_length(resposta_empresa) > 1000;
