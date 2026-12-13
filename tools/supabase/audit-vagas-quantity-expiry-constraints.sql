-- Auditoria SOMENTE-LEITURA do historico de vagas antes do VALIDATE
-- (migration 20261212240000). Uma linha por constraint: quantas linhas
-- violam e ate 5 ids de exemplo. Nao altera nada: corrigir quantidade ou
-- expiracao de vaga legada e decisao de dados do admin/dono da vaga.
SELECT 'vagas_quantidade_positiva' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE vagas_quantidade < 1 LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE vagas_quantidade < 1
UNION ALL
SELECT 'vagas_expires_at_after_created_at',
       count(*),
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE expires_at IS NOT NULL AND expires_at <= created_at LIMIT 5) e)
FROM public.vagas WHERE expires_at IS NOT NULL AND expires_at <= created_at;
