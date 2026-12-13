-- Auditoria SOMENTE-LEITURA do historico de vagas antes do VALIDATE
-- (migration 20261212220000). FUSAO onda 12: cobre so a constraint que
-- restou do conjunto da onda 9 (vagas_salario_texto_nonblank) — valores,
-- faixa e modo sao auditados por audit-vagas-salary-mode-constraints.sql
-- (conjunto unico da 20261212200000) e quantidade/expiracao por
-- audit-vagas-quantity-expiry-constraints.sql. Uma linha: quantas linhas
-- violam e ate 5 ids de exemplo. Nao altera nada: corrigir salario de
-- vaga legada e decisao de dados do admin/dono da vaga.
SELECT 'vagas_salario_texto_nonblank' AS constraint_name,
       count(*) AS violations,
       (SELECT array_agg(id) FROM (SELECT id FROM public.vagas WHERE salario_texto IS NOT NULL AND (length(btrim(salario_texto)) = 0 OR length(salario_texto) > 120) LIMIT 5) e) AS sample_ids
FROM public.vagas WHERE salario_texto IS NOT NULL AND (length(btrim(salario_texto)) = 0 OR length(salario_texto) > 120);
