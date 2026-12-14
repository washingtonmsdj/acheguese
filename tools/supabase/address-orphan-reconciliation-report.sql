-- Relatório READ-ONLY de órfãos legados de Address (issue #649).
--
-- Contexto: a migração 20261113080000 torna Address+Business atômico e
-- idempotente para o fluxo novo, mas Address criado pelo fluxo antigo
-- (browser escrevia antes do Business) pode ter ficado sem referência.
-- Este relatório só classifica, espelhando
-- src/core/address/reconciliation/addressOrphanClassifier.ts.
-- NENHUMA deleção, TTL ou mutação é autorizada por este relatório:
-- candidato exige auditoria manual com zero referências confirmadas,
-- proprietário identificado (ou ausência provada) e registro.
--
-- Privacidade: não lê rua, número, complemento, CEP nem coordenadas.
-- Só ids, proprietário, verificação, timestamps e contagens.
--
-- Como rodar: psql/SQL editor com papel de leitura ampla (service_role
-- ou postgres), transação read-only. Recibos de operação
-- (private.business_operation_receipts) só existem após o rollout da
-- #660 e NÃO são referenciados aqui (referência a tabela ausente
-- quebraria o relatório pré-rollout); após o rollout, some a contagem
-- de recibos como mais uma fonte antes de concluir qualquer candidato.

BEGIN TRANSACTION READ ONLY;

WITH reference_counts AS (
  SELECT
    a.id AS address_id,
    a.owner_user_id,
    a.is_verified,
    a.verification_status,
    a.created_at,
    a.updated_at,
    (SELECT count(*) FROM public.user_residences r
      WHERE r.address_id = a.id) AS user_residences,
    (SELECT count(*) FROM public.business_data b
      WHERE b.address_id = a.id) AS business_data,
    (SELECT count(*) FROM public.professional_data p
      WHERE p.address_id = a.id) AS professional_data,
    (SELECT count(*) FROM public.tourist_points t
      WHERE t.address_id = a.id) AS tourist_points,
    (SELECT count(*) FROM public.public_business_search s
      WHERE s.address_id = a.id) AS public_business_search,
    (SELECT count(*) FROM public.ride_requests rr
      WHERE rr.pickup_address_id = a.id) AS ride_pickup,
    (SELECT count(*) FROM public.ride_requests rr
      WHERE rr.dropoff_address_id = a.id) AS ride_dropoff,
    0 AS operation_receipts -- pós-#660: contar private.business_operation_receipts
  FROM public.addresses a
),
classified AS (
  SELECT
    *,
    (user_residences + business_data + professional_data + tourist_points
      + public_business_search + ride_pickup + ride_dropoff
      + operation_receipts) AS total_references,
    CASE
      WHEN (user_residences + business_data + professional_data
        + tourist_points + public_business_search + ride_pickup
        + ride_dropoff + operation_receipts) > 0 THEN 'referenced'
      WHEN owner_user_id IS NOT NULL THEN 'owner-held-unreferenced'
      WHEN is_verified OR verification_status = 'verified'
        THEN 'verified-unreferenced'
      ELSE 'orphan-candidate'
    END AS category
  FROM reference_counts
)
-- 1) Resumo por categoria.
SELECT category, count(*) AS addresses
FROM classified
GROUP BY category
ORDER BY category;

-- 2) Detalhe acionável: só não-referenciados, sem dado pessoal.
--    Idade é informativa, nunca critério (sem TTL).
SELECT
  address_id,
  category,
  owner_user_id,
  is_verified,
  verification_status,
  created_at,
  updated_at,
  floor(extract(epoch FROM (now() - created_at)) / 86400)::bigint
    AS age_days_informational,
  total_references
FROM classified
WHERE total_references = 0
ORDER BY category, created_at
LIMIT 500;

ROLLBACK;
