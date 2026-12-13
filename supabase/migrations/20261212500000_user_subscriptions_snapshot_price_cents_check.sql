-- CHECK de validade do dinheiro embutido no snapshot de
-- contrato (user_subscriptions.contract_snapshot ->>
-- catalog_item -> catalog_pricing_policy -> price_cents)
-- -- onda 32 da lane de pagamentos.
--
-- Causa raiz: as ondas 19-31 fecharam toda coluna de
-- dinheiro da linhagem (numeric/decimal e inteira) com
-- CHECK no banco. Sobrou o dinheiro que nao vive em
-- coluna: o que vive dentro de JSONB. A varredura desta
-- onda cruzou os JSONB do dominio de pagamentos e so um
-- carrega dinheiro de registro:
--
--   public.user_subscriptions  contract_snapshot JSONB
--     (20260421000001), "snapshot imutavel dos termos
--     contratados (items, pricing, entitlements)". O
--     escritor vivo (Edge Function billing-webhook,
--     handleSubscriptionChange) monta o snapshot com o
--     item de catalogo INTEIRO vindo do embed do
--     PostgREST -- inclusive catalog_pricing_policy
--     (price_cents, currency, billing_period,
--     stripe_price_id) -- e grava por escrita direta na
--     tabela com service_role. A coluna de origem
--     (catalog_pricing_policy.price_cents) tem CHECK
--     desde a onda 19, mas a COPIA dentro do snapshot
--     nao tinha juiz nenhum: escrita direta na tabela,
--     drift de painel ou escritor futuro gravam
--     price_cents negativo, fracionario ou texto dentro
--     do registro imutavel do contrato sem ninguem
--     recusar. price_cents e centavos: inteiro >= 0 por
--     definicao; qualquer outra forma e bug/corrupcao.
--
-- Auditados e deliberadamente fora desta CHECK:
--   * billing_transactions.metadata -- o unico escritor
--     vivo (log_billing_transaction via billing-webhook)
--     grava so chaves sem dinheiro (subscription_id,
--     plan_code, status_v2, has_snapshot, invoice_number,
--     attempt_count); nao ha chave de dinheiro declarada
--     pra julgar, e inventar lista de chaves seria
--     inventar contrato.
--   * billing_audit_log.old_data/new_data -- copias de
--     linha gravadas por trigger a partir da propria
--     user_subscriptions: herdam os valores julgados na
--     escrita da linha de origem.
--   * stripe_webhook_events.event_data -- payload bruto
--     do provedor, evidencia por desenho (doutrina da
--     onda 31): nao se julga a prova, julga-se o
--     registro derivado dela.
--   * order_items.item_snapshot -- snapshot descritivo
--     (variantes/adicionais); o dinheiro do pedido vive
--     nas colunas unit_price/addons_total/line_total,
--     com CHECK desde o nascimento e das ondas de
--     delivery.
--   * contract_snapshot.overrides.pricing (DTO do app)
--     -- nenhum escritor vivo grava overrides e nao ha
--     chave de dinheiro declarada nele: nada a julgar.
--   * O JSONB de resposta da cotacao de mobilidade
--     (20260916101202) e transitorio e nasce da coluna
--     amount ja julgada da propria cotacao.
--
-- O juiz: CHECK com jsonb_path_exists (expressao
-- imutavel, mesma familia dos operadores ->> e
-- jsonb_typeof que a linhagem ja usa em CHECKs) -- todo
-- price_cents alcancavel em
-- contract_snapshot.catalog_item.catalog_pricing_policy
-- precisa ser numero JSON, inteiro e >= 0. Os dois
-- caminhos cobrem as duas formas do embed: array
-- (um-para-muitos, a forma real do PostgREST) e objeto.
-- Snapshot NULL, snapshot sem catalog_item (o legado
-- migrado de 20260421000004 so tem
-- migrated_from/migrated_at/original_plan_tier/
-- original_status/legacy_id) e pricing ausente seguem
-- validos: ausencia nunca vira valor inventado. Quem
-- le o snapshot (EntitlementResolver) so consome
-- entitlements; nenhum leitor depende de price_cents
-- invalido.
--
-- A tabela nasceu da linhagem de migrations: sem guarda
-- de ausencia e nenhuma criacao de tabela inventada.
--
-- NOT VALID: vale para toda escrita nova sem travar o
-- deploy se houver linha historica suja; o saneamento
-- do legado segue o ciclo das ondas 8/21/23-31 --
-- auditoria somente-leitura
-- (tools/supabase/audit-user-subscriptions-snapshot-money-constraints.sql),
-- correcao das linhas apontadas e VALIDATE CONSTRAINT
-- na migration 20261212510000, que falha fechado se o
-- historico ainda estiver sujo. Nenhuma correcao de
-- saneamento roda aqui: valor historico e decisao de
-- dados do admin.

ALTER TABLE public.user_subscriptions
  ADD CONSTRAINT user_subscriptions_contract_snapshot_price_cents_valid
    CHECK (
      contract_snapshot IS NULL
      OR (
        NOT jsonb_path_exists(
          contract_snapshot,
          '$.catalog_item.catalog_pricing_policy[*].price_cents ? (@.type() != "number" || @ < 0 || @ != @.floor())'
        )
        AND NOT jsonb_path_exists(
          contract_snapshot,
          '$.catalog_item.catalog_pricing_policy.price_cents ? (@.type() != "number" || @ < 0 || @ != @.floor())'
        )
      )
    ) NOT VALID;
