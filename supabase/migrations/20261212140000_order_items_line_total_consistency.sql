-- Consistencia de line_total dos itens do pedido (public.order_items).
--
-- Causa raiz: a formula quantity * unit_price + addons_total existia so no
-- cliente (OrderDraftService). A edge delivery-rpc repassava o line_total do
-- chamador, o RPC delivery_create_order gravava esse valor sem conferir
-- (e no fallback sem line_total ignorava addons_total) e a tabela so exigia
-- line_total >= 0, sem CHECK de addons_total. Cliente autenticado chamando
-- a edge direto gravava item com line_total arbitrario e items_total
-- divergente da soma dos itens.
--
-- NOT VALID: vale para toda escrita nova sem travar o deploy se houver
-- linha historica divergente; VALIDATE CONSTRAINT fica para depois da
-- auditoria/limpeza dos dados existentes.

ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_addons_total_non_negative
    CHECK (addons_total >= 0) NOT VALID,
  ADD CONSTRAINT order_items_line_total_matches_formula
    CHECK (line_total = quantity * unit_price + addons_total) NOT VALID;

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
    v_quantity := (v_item->>'quantity')::INTEGER;
    v_unit_price := (v_item->>'unit_price')::DECIMAL;
    v_addons_total := COALESCE((v_item->>'addons_total')::DECIMAL, 0);
    v_line_total := v_quantity * v_unit_price + v_addons_total;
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
