-- structured_item de pizza (public.order_items).
--
-- Causa raiz: item_snapshot.structured_item ia cru em todas as
-- camadas (unknown no cliente, sem validacao na edge/RPC/DB): kind
-- desconhecido, snapshot/price_breakdown divergentes do cobrado
-- (unit_price, quantity, addons_total, line_total, componentes
-- size/flavor/dough/edge e flavor_unit_price fora da price_rule)
-- eram gravados como estavam -- cozinha/recibo lendo pizza que nao
-- fecha com o pago. Regra espelhada em structuredItem.ts
-- (OrderDraftService), edge delivery-rpc, neste RPC (validacao
-- profunda, incl. sabores/fracoes/regra) e na CHECK abaixo
-- (consistencia numerica central para escrita fora do RPC).
-- structured_item ausente/null segue valido (item nao estruturado).
--
-- NOT VALID na CHECK: vale para escrita nova sem travar o deploy se
-- houver linha historica divergente.

ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_structured_item_matches_charged
    CHECK (
      CASE
        WHEN NOT (item_snapshot ? 'structured_item')
             OR jsonb_typeof(item_snapshot->'structured_item') = 'null'
          THEN true
        WHEN jsonb_typeof(item_snapshot->'structured_item') <> 'object'
             OR item_snapshot->'structured_item'->>'kind' IS DISTINCT FROM 'pizza'
             OR jsonb_typeof(item_snapshot->'structured_item'->'snapshot')
                  <> 'object'
             OR jsonb_typeof(item_snapshot->'structured_item'->'price_breakdown')
                  <> 'object'
          THEN false
        WHEN jsonb_typeof(item_snapshot->'structured_item'->'snapshot'->'unit_price') <> 'number'
             OR jsonb_typeof(item_snapshot->'structured_item'->'snapshot'->'line_total') <> 'number'
             OR jsonb_typeof(item_snapshot->'structured_item'->'snapshot'->'quantity') <> 'number'
             OR jsonb_typeof(item_snapshot->'structured_item'->'price_breakdown'->'size_price') <> 'number'
             OR jsonb_typeof(item_snapshot->'structured_item'->'price_breakdown'->'flavor_price') <> 'number'
             OR jsonb_typeof(item_snapshot->'structured_item'->'price_breakdown'->'dough_price') <> 'number'
             OR jsonb_typeof(item_snapshot->'structured_item'->'price_breakdown'->'edge_price') <> 'number'
             OR jsonb_typeof(item_snapshot->'structured_item'->'price_breakdown'->'addons_total') <> 'number'
             OR jsonb_typeof(item_snapshot->'structured_item'->'price_breakdown'->'unit_price') <> 'number'
             OR jsonb_typeof(item_snapshot->'structured_item'->'price_breakdown'->'line_total') <> 'number'
          THEN false
        ELSE (item_snapshot->'structured_item'->'snapshot'->>'unit_price')::DECIMAL
               = unit_price
             AND (item_snapshot->'structured_item'->'snapshot'->>'line_total')::DECIMAL
               = line_total
             AND (item_snapshot->'structured_item'->'snapshot'->>'quantity')::DECIMAL
               = quantity
             AND (item_snapshot->'structured_item'->'price_breakdown'->>'unit_price')::DECIMAL
               = unit_price
             AND (item_snapshot->'structured_item'->'price_breakdown'->>'line_total')::DECIMAL
               = line_total
             AND (item_snapshot->'structured_item'->'price_breakdown'->>'addons_total')::DECIMAL
               = addons_total
             AND (item_snapshot->'structured_item'->'price_breakdown'->>'size_price')::DECIMAL
                 + (item_snapshot->'structured_item'->'price_breakdown'->>'flavor_price')::DECIMAL
                 + (item_snapshot->'structured_item'->'price_breakdown'->>'dough_price')::DECIMAL
                 + (item_snapshot->'structured_item'->'price_breakdown'->>'edge_price')::DECIMAL
               = unit_price
      END
    ) NOT VALID;

CREATE OR REPLACE FUNCTION public.delivery_create_order(
  p_customer_profile_id UUID,
  p_merchant_profile_id UUID,
  p_courier_profile_id UUID,
  p_payment_mode public.payment_mode,
  p_delivery_mode public.delivery_mode,
  p_financial_status public.financial_status,
  p_items_total DECIMAL,
  p_delivery_fee DECIMAL,
  p_discount_total DECIMAL,
  p_order_total DECIMAL,
  p_platform_fee_amount DECIMAL,
  p_merchant_net_amount DECIMAL,
  p_courier_amount DECIMAL,
  p_source_type public.order_source_type,
  p_source_id TEXT,
  p_source_reference TEXT,
  p_source_metadata JSONB,
  p_order_items JSONB,
  p_payment_method TEXT,
  p_external_payment_reference TEXT,
  p_notes TEXT,
  p_actor_profile_id UUID
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.orders;
  v_item JSONB;
  v_quantity INTEGER;
  v_unit_price DECIMAL;
  v_addons_total DECIMAL;
  v_line_total DECIMAL;
  v_items_total DECIMAL := 0;
  v_addon JSONB;
  v_snapshot_addons_total DECIMAL;
  v_structured JSONB;
  v_pizza JSONB;
  v_breakdown JSONB;
  v_flavor JSONB;
  v_size_base DECIMAL;
  v_fraction_total DECIMAL;
  v_weighted_flavor DECIMAL;
  v_flavor_price_sum DECIMAL;
  v_flavor_price_max DECIMAL;
  v_expected_flavor DECIMAL;
  v_edge_price DECIMAL;
  v_dough_price DECIMAL;
  v_structured_addons_total DECIMAL;
  v_is_service_role BOOLEAN := coalesce(auth.role(), '') = 'service_role';
  v_is_admin BOOLEAN := coalesce(public.is_admin_from_roles(auth.uid()), false);
BEGIN
  IF p_actor_profile_id IS NULL THEN
    RAISE EXCEPTION 'actor_profile_id is required';
  END IF;

  IF NOT public.auth_can_access_profile(p_actor_profile_id) THEN
    RAISE EXCEPTION 'actor_profile_id is not owned by the authenticated user: %', p_actor_profile_id;
  END IF;

  IF NOT (
    p_actor_profile_id = p_customer_profile_id
    OR p_actor_profile_id = p_merchant_profile_id
    OR v_is_service_role
    OR v_is_admin
  ) THEN
    RAISE EXCEPTION 'actor_profile_id is not allowed to create this order: %', p_actor_profile_id;
  END IF;

  -- line_total e derivado (quantity * unit_price + addons_total): valor
  -- divergente do chamador e recusado e items_total precisa fechar com a
  -- soma dos itens, antes de gravar qualquer linha.
  IF p_order_items IS NULL OR jsonb_typeof(p_order_items) <> 'array'
     OR jsonb_array_length(p_order_items) = 0 THEN
    RAISE EXCEPTION 'order_items is required';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_order_items)
  LOOP
    -- quantity fracionaria/fora da faixa: validar o texto ANTES do cast
    -- para INTEGER, que estourava erro cru (edge ja exige inteiro
    -- 1..1000, cliente OrderDraftService idem).
    IF (v_item->>'quantity') IS NULL
       OR (v_item->>'quantity') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'quantity deve ser inteiro entre 1 e 1000: %',
        v_item->>'quantity';
    END IF;
    v_quantity := (v_item->>'quantity')::INTEGER;
    IF v_quantity <= 0 OR v_quantity > 1000 THEN
      RAISE EXCEPTION 'quantity deve ser inteiro entre 1 e 1000: %',
        v_item->>'quantity';
    END IF;
    v_unit_price := (v_item->>'unit_price')::DECIMAL;
    v_addons_total := COALESCE((v_item->>'addons_total')::DECIMAL, 0);
    v_line_total := v_quantity * v_unit_price + v_addons_total;
    -- Snapshot de addons detalhado fecha com addons_total cobrado:
    -- quantity inteira, total_price = unit_price * quantity e soma =
    -- addons_total. Snapshot sem addons com addons_total > 0 segue
    -- valido (extra generico business/service).
    IF v_item->'item_snapshot'->'addons' IS NOT NULL
       AND jsonb_typeof(v_item->'item_snapshot'->'addons') <> 'array' THEN
      RAISE EXCEPTION 'item_snapshot.addons deve ser array';
    END IF;
    IF jsonb_typeof(v_item->'item_snapshot'->'addons') = 'array'
       AND jsonb_array_length(v_item->'item_snapshot'->'addons') > 0 THEN
      IF jsonb_array_length(v_item->'item_snapshot'->'addons') > 100 THEN
        RAISE EXCEPTION 'item_snapshot.addons excede 100 itens';
      END IF;
      v_snapshot_addons_total := 0;
      FOR v_addon IN
        SELECT * FROM jsonb_array_elements(v_item->'item_snapshot'->'addons')
      LOOP
        -- Texto antes do cast: OR nao garante curto-circuito no Postgres.
        IF coalesce(trim(v_addon->>'name'), '') = ''
           OR (v_addon->>'quantity') IS NULL
           OR (v_addon->>'quantity') !~ '^[0-9]+$' THEN
          RAISE EXCEPTION 'addon do snapshot invalido ou divergente: %', v_addon;
        END IF;
        IF (v_addon->>'quantity')::INTEGER <= 0
           OR (v_addon->>'quantity')::INTEGER > 1000
           OR coalesce((v_addon->>'unit_price')::DECIMAL, -1) < 0
           OR coalesce((v_addon->>'total_price')::DECIMAL, -1) < 0
           OR (v_addon->>'total_price')::DECIMAL
              <> (v_addon->>'unit_price')::DECIMAL
                 * (v_addon->>'quantity')::INTEGER THEN
          RAISE EXCEPTION 'addon do snapshot invalido ou divergente: %', v_addon;
        END IF;
        v_snapshot_addons_total := v_snapshot_addons_total
          + (v_addon->>'total_price')::DECIMAL;
      END LOOP;
      IF v_snapshot_addons_total <> v_addons_total THEN
        RAISE EXCEPTION
          'soma dos addons do snapshot divergente de addons_total: % <> %',
          v_snapshot_addons_total, v_addons_total;
      END IF;
    END IF;
    -- Variante/base do snapshot fecha com unit_price cobrado:
    -- base >= 0, nome presente, ajuste (pode ser negativo) somado a
    -- base igual ao unit_price. Variante sem base e recusada.
    IF jsonb_typeof(v_item->'item_snapshot'->'variant') = 'object' THEN
      IF jsonb_typeof(v_item->'item_snapshot'->'base_unit_price')
           IS DISTINCT FROM 'number'
         OR coalesce(trim(v_item->'item_snapshot'->'variant'->>'name'), '') = ''
         OR jsonb_typeof(
              v_item->'item_snapshot'->'variant'->'price_adjustment'
            ) IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'variant do snapshot invalida ou sem base_unit_price: %',
          v_item->'item_snapshot'->'variant';
      END IF;
      IF (v_item->'item_snapshot'->>'base_unit_price')::DECIMAL < 0
         OR (v_item->'item_snapshot'->>'base_unit_price')::DECIMAL
            + (v_item->'item_snapshot'->'variant'->>'price_adjustment')::DECIMAL
            <> v_unit_price THEN
        RAISE EXCEPTION
          'base_unit_price + variant.price_adjustment divergente de unit_price: % <> %',
          (v_item->'item_snapshot'->>'base_unit_price')::DECIMAL
            + (v_item->'item_snapshot'->'variant'->>'price_adjustment')::DECIMAL,
          v_unit_price;
      END IF;
    ELSIF v_item->'item_snapshot' ? 'base_unit_price'
          AND jsonb_typeof(v_item->'item_snapshot'->'base_unit_price') <> 'null'
    THEN
      IF jsonb_typeof(v_item->'item_snapshot'->'base_unit_price')
           IS DISTINCT FROM 'number'
         OR (v_item->'item_snapshot'->>'base_unit_price')::DECIMAL < 0
         OR (v_item->'item_snapshot'->>'base_unit_price')::DECIMAL
            <> v_unit_price THEN
        RAISE EXCEPTION
          'base_unit_price divergente de unit_price: % <> %',
          v_item->'item_snapshot'->>'base_unit_price', v_unit_price;
      END IF;
    END IF;
    -- structured_item de pizza fecha com o cobrado: kind/snapshot/
    -- breakdown, sabores (fracoes somam 1), flavor_unit_price pela
    -- price_rule, edge/dough/addons e componentes do breakdown.
    v_structured := v_item->'item_snapshot'->'structured_item';
    IF v_structured IS NOT NULL
       AND jsonb_typeof(v_structured) <> 'null' THEN
      IF jsonb_typeof(v_structured) <> 'object'
         OR v_structured->>'kind' IS DISTINCT FROM 'pizza'
         OR jsonb_typeof(v_structured->'snapshot') <> 'object'
         OR jsonb_typeof(v_structured->'price_breakdown') <> 'object' THEN
        RAISE EXCEPTION 'structured_item invalido ou divergente: %',
          v_structured;
      END IF;
      v_pizza := v_structured->'snapshot';
      v_breakdown := v_structured->'price_breakdown';
      IF v_pizza->>'niche_key' IS DISTINCT FROM 'pizza'
         OR coalesce(trim(v_pizza->>'item_name'), '') = ''
         OR v_pizza->>'price_rule' IS NULL
         OR v_pizza->>'price_rule' NOT IN (
              'highest_price', 'average_price', 'weighted_average',
              'fixed_base_plus_flavors')
         OR jsonb_typeof(v_pizza->'size') <> 'object'
         OR coalesce(trim(v_pizza->'size'->>'name'), '') = ''
         OR jsonb_typeof(v_pizza->'size'->'base_price') <> 'number'
         OR jsonb_typeof(v_pizza->'size'->'max_flavors') <> 'number'
         OR jsonb_typeof(v_pizza->'flavors') <> 'array'
         OR jsonb_typeof(v_pizza->'flavor_count') <> 'number' THEN
        RAISE EXCEPTION 'structured_item invalido ou divergente: %',
          v_structured;
      END IF;
      v_size_base := (v_pizza->'size'->>'base_price')::DECIMAL;
      IF v_size_base < 0
         OR (v_pizza->'size'->>'max_flavors')::DECIMAL < 1
         OR (v_pizza->'size'->>'max_flavors')::DECIMAL
            <> trunc((v_pizza->'size'->>'max_flavors')::DECIMAL)
         OR jsonb_array_length(v_pizza->'flavors') < 1
         OR jsonb_array_length(v_pizza->'flavors')
            > (v_pizza->'size'->>'max_flavors')::INTEGER
         OR coalesce((v_pizza->>'flavor_count')::DECIMAL, -1)
            <> jsonb_array_length(v_pizza->'flavors') THEN
        RAISE EXCEPTION 'structured_item invalido ou divergente: %',
          v_structured;
      END IF;
      v_fraction_total := 0;
      v_weighted_flavor := 0;
      v_flavor_price_sum := 0;
      v_flavor_price_max := 0;
      FOR v_flavor IN SELECT * FROM jsonb_array_elements(v_pizza->'flavors')
      LOOP
        IF jsonb_typeof(v_flavor) <> 'object'
           OR coalesce(trim(v_flavor->>'name'), '') = ''
           OR jsonb_typeof(v_flavor->'fraction') <> 'number'
           OR jsonb_typeof(v_flavor->'unit_price_at_purchase') <> 'number' THEN
          RAISE EXCEPTION 'structured_item invalido ou divergente: %',
            v_structured;
        END IF;
        IF (v_flavor->>'fraction')::DECIMAL <= 0
           OR (v_flavor->>'fraction')::DECIMAL > 1
           OR (v_flavor->>'unit_price_at_purchase')::DECIMAL < 0 THEN
          RAISE EXCEPTION 'structured_item invalido ou divergente: %',
            v_structured;
        END IF;
        v_fraction_total := v_fraction_total
          + (v_flavor->>'fraction')::DECIMAL;
        v_weighted_flavor := v_weighted_flavor
          + (v_flavor->>'unit_price_at_purchase')::DECIMAL
            * (v_flavor->>'fraction')::DECIMAL;
        v_flavor_price_sum := v_flavor_price_sum
          + (v_flavor->>'unit_price_at_purchase')::DECIMAL;
        v_flavor_price_max := GREATEST(v_flavor_price_max,
          (v_flavor->>'unit_price_at_purchase')::DECIMAL);
      END LOOP;
      IF abs(v_fraction_total - 1) > 0.001 THEN
        RAISE EXCEPTION 'structured_item invalido ou divergente: %',
          v_structured;
      END IF;
      v_expected_flavor := round(CASE v_pizza->>'price_rule'
        WHEN 'highest_price' THEN v_flavor_price_max
        WHEN 'average_price' THEN v_flavor_price_sum
          / jsonb_array_length(v_pizza->'flavors')
        WHEN 'fixed_base_plus_flavors' THEN v_size_base + v_weighted_flavor
        ELSE v_weighted_flavor
      END, 2);
      IF jsonb_typeof(v_pizza->'flavor_unit_price') <> 'number'
         OR (v_pizza->>'flavor_unit_price')::DECIMAL <> v_expected_flavor THEN
        RAISE EXCEPTION
          'structured_item flavor_unit_price divergente da regra de preco: % <> %',
          v_pizza->>'flavor_unit_price', v_expected_flavor;
      END IF;
      v_edge_price := 0;
      IF v_pizza->'edge' IS NOT NULL
         AND jsonb_typeof(v_pizza->'edge') <> 'null' THEN
        IF jsonb_typeof(v_pizza->'edge') <> 'object'
           OR coalesce(trim(v_pizza->'edge'->>'name'), '') = ''
           OR jsonb_typeof(v_pizza->'edge'->'price') <> 'number'
           OR (v_pizza->'edge'->>'price')::DECIMAL < 0 THEN
          RAISE EXCEPTION 'structured_item invalido ou divergente: %',
            v_structured;
        END IF;
        v_edge_price := (v_pizza->'edge'->>'price')::DECIMAL;
      END IF;
      v_dough_price := 0;
      IF v_pizza->'dough' IS NOT NULL
         AND jsonb_typeof(v_pizza->'dough') <> 'null' THEN
        IF jsonb_typeof(v_pizza->'dough') <> 'object'
           OR coalesce(trim(v_pizza->'dough'->>'name'), '') = ''
           OR jsonb_typeof(v_pizza->'dough'->'price_adjustment') <> 'number' THEN
          RAISE EXCEPTION 'structured_item invalido ou divergente: %',
            v_structured;
        END IF;
        v_dough_price := (v_pizza->'dough'->>'price_adjustment')::DECIMAL;
      END IF;
      IF jsonb_typeof(v_pizza->'addons') <> 'array'
         OR jsonb_array_length(v_pizza->'addons') > 100 THEN
        RAISE EXCEPTION 'structured_item invalido ou divergente: %',
          v_structured;
      END IF;
      v_structured_addons_total := 0;
      FOR v_addon IN SELECT * FROM jsonb_array_elements(v_pizza->'addons')
      LOOP
        IF jsonb_typeof(v_addon) <> 'object'
           OR coalesce(trim(v_addon->>'name'), '') = ''
           OR (v_addon->>'quantity') IS NULL
           OR (v_addon->>'quantity') !~ '^[0-9]+$'
           OR jsonb_typeof(v_addon->'price') <> 'number' THEN
          RAISE EXCEPTION 'structured_item invalido ou divergente: %',
            v_structured;
        END IF;
        IF (v_addon->>'quantity')::INTEGER <= 0
           OR (v_addon->>'quantity')::INTEGER > 1000
           OR (v_addon->>'price')::DECIMAL < 0 THEN
          RAISE EXCEPTION 'structured_item invalido ou divergente: %',
            v_structured;
        END IF;
        v_structured_addons_total := v_structured_addons_total
          + (v_addon->>'price')::DECIMAL
            * (v_addon->>'quantity')::INTEGER;
      END LOOP;
      IF jsonb_typeof(v_pizza->'unit_price') <> 'number'
         OR jsonb_typeof(v_pizza->'line_total') <> 'number'
         OR jsonb_typeof(v_pizza->'quantity') <> 'number'
         OR jsonb_typeof(v_breakdown->'size_price') <> 'number'
         OR jsonb_typeof(v_breakdown->'flavor_price') <> 'number'
         OR jsonb_typeof(v_breakdown->'dough_price') <> 'number'
         OR jsonb_typeof(v_breakdown->'edge_price') <> 'number'
         OR jsonb_typeof(v_breakdown->'addons_total') <> 'number'
         OR jsonb_typeof(v_breakdown->'unit_price') <> 'number'
         OR jsonb_typeof(v_breakdown->'line_total') <> 'number' THEN
        RAISE EXCEPTION 'structured_item invalido ou divergente: %',
          v_structured;
      END IF;
      -- CASE WHEN entre parenteses na condicao abaixo: em profundidade 0 o
      -- parser do plpgsql le CASE WHEN como abertura de CASE statement e
      -- consome o corpo ate o fim (syntax error at end of input).
      IF (v_pizza->>'quantity')::DECIMAL <> v_quantity
         OR (v_pizza->>'unit_price')::DECIMAL <> v_unit_price
         OR (v_pizza->>'line_total')::DECIMAL <> v_line_total
         OR (v_breakdown->>'unit_price')::DECIMAL <> v_unit_price
         OR (v_breakdown->>'line_total')::DECIMAL <> v_line_total
         OR (v_breakdown->>'addons_total')::DECIMAL <> v_addons_total
         OR v_structured_addons_total <> v_addons_total
         OR (v_breakdown->>'flavor_price')::DECIMAL <> v_expected_flavor
         OR (v_breakdown->>'edge_price')::DECIMAL <> v_edge_price
         OR (v_breakdown->>'dough_price')::DECIMAL <> v_dough_price
         OR (v_breakdown->>'size_price')::DECIMAL <>
            (CASE WHEN v_pizza->>'price_rule' = 'fixed_base_plus_flavors'
                 THEN 0 ELSE v_size_base END)
         OR (v_breakdown->>'size_price')::DECIMAL
            + (v_breakdown->>'flavor_price')::DECIMAL
            + (v_breakdown->>'dough_price')::DECIMAL
            + (v_breakdown->>'edge_price')::DECIMAL <> v_unit_price THEN
        RAISE EXCEPTION
          'structured_item divergente de unit_price/quantity/addons_total/line_total: %',
          v_structured;
      END IF;
    END IF;
    IF (v_item->>'line_total') IS NOT NULL
       AND (v_item->>'line_total')::DECIMAL <> v_line_total THEN
      RAISE EXCEPTION 'line_total divergente do calculo esperado: % <> %',
        (v_item->>'line_total')::DECIMAL, v_line_total;
    END IF;
    v_items_total := v_items_total + v_line_total;
  END LOOP;

  IF v_items_total <> p_items_total THEN
    RAISE EXCEPTION 'items_total divergente da soma dos itens: % <> %',
      p_items_total, v_items_total;
  END IF;

  INSERT INTO public.orders (
    customer_profile_id,
    merchant_profile_id,
    courier_profile_id,
    payment_mode,
    delivery_mode,
    logistics_status,
    financial_status,
    items_total,
    delivery_fee,
    discount_total,
    order_total,
    platform_fee_amount,
    merchant_net_amount,
    courier_amount,
    source_type,
    source_id,
    source_reference,
    source_metadata,
    payment_method,
    external_payment_reference,
    notes
  ) VALUES (
    p_customer_profile_id,
    p_merchant_profile_id,
    p_courier_profile_id,
    p_payment_mode,
    p_delivery_mode,
    'pending',
    p_financial_status,
    p_items_total,
    p_delivery_fee,
    p_discount_total,
    p_order_total,
    p_platform_fee_amount,
    p_merchant_net_amount,
    p_courier_amount,
    p_source_type,
    p_source_id,
    p_source_reference,
    p_source_metadata,
    p_payment_method,
    p_external_payment_reference,
    p_notes
  ) RETURNING * INTO v_order;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_order_items)
  LOOP
    INSERT INTO public.order_items (
      order_id,
      source_item_id,
      sku,
      name,
      quantity,
      unit_price,
      addons_total,
      line_total,
      notes,
      item_snapshot,
      metadata
    ) VALUES (
      v_order.id,
      v_item->>'source_item_id',
      v_item->>'sku',
      v_item->>'name',
      (v_item->>'quantity')::INTEGER,
      (v_item->>'unit_price')::DECIMAL,
      COALESCE((v_item->>'addons_total')::DECIMAL, 0),
      (v_item->>'quantity')::INTEGER * (v_item->>'unit_price')::DECIMAL
        + COALESCE((v_item->>'addons_total')::DECIMAL, 0),
      v_item->>'notes',
      COALESCE(v_item->'item_snapshot', '{}'::jsonb),
      COALESCE(v_item->'metadata', '{}'::jsonb)
    );
  END LOOP;

  RETURN v_order;
END;
$$;
