// ══════════════════════════════════════════════════════════════════════════
// EDGE FUNCTION: billing-create-portal
// ══════════════════════════════════════════════════════════════════════════
//
// Cria uma sessão do Stripe Customer Portal para o usuário gerenciar
// sua assinatura, métodos de pagamento e faturas.
//
// Rate Limit: 30 requisições por minuto por usuário
// Auth: Requer autenticação
//
// ══════════════════════════════════════════════════════════════════════════

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { withServerSupabaseFetch } from '../_shared/supabaseFetch.ts';
import Stripe from 'https://esm.sh/stripe@14.21.0'
import { requireOperationalAccount } from '../_shared/accountOperational.ts'
import { validateBody, createPortalSchema, validationErrorResponse, type CreatePortalBody } from '../_shared/validation.ts'
import {
  errorResponse,
  getAllSecurityHeaders,
  getTrustedClientIp,
  rateLimitMiddleware,
  readJsonBody,
  requireHttpMethod,
} from '../_shared/security.ts'

const ALLOWED_METHODS = 'POST, OPTIONS'

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 204, headers: getAllSecurityHeaders(ALLOWED_METHODS, req) })
  }

  const methodError = requireHttpMethod(req, ['POST'], ALLOWED_METHODS)
  if (methodError) return methodError

  const rl = await rateLimitMiddleware(req, 30, 60000)
  if (rl) return rl

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return errorResponse('Missing authorization header', 401)
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      withServerSupabaseFetch({ global: { headers: { Authorization: authHeader } } })
    )

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser()

    if (userError || !user) {
      return errorResponse('Invalid token', 401)
    }

    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', withServerSupabaseFetch())

    const accountOperationalError = await requireOperationalAccount(
      supabaseAdmin,
      user.id,
      req,
      ALLOWED_METHODS,
    )
    if (accountOperationalError) return accountOperationalError

    const rawBody = await readJsonBody<CreatePortalBody>(req, {
      maxBytes: 4096,
      methods: ALLOWED_METHODS,
    })
    if (!rawBody.ok) return rawBody.response

    const validation = validateBody<CreatePortalBody>(rawBody.data, createPortalSchema)
    if (!validation.ok) {
      return validationErrorResponse(validation.errors, ALLOWED_METHODS, req)
    }
    const { returnUrl } = validation.data!

    const { data: subscription, error: subError } = await supabaseAdmin
      .from('user_subscriptions')
      .select('stripe_customer_id')
      .eq('user_id', user.id)
      .not('stripe_customer_id', 'is', null)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (subError || !subscription?.stripe_customer_id) {
      return errorResponse('No active subscription found', 404)
    }

    const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', {
      apiVersion: '2023-10-16',
      // Prazo explícito por chamada ao Stripe: é o padrão do SDK (80s),
      // declarado para nenhuma chamada upstream ficar sem prazo visível.
      timeout: 80_000,
    })

    const session = await stripe.billingPortal.sessions.create({
      customer: subscription.stripe_customer_id,
      return_url: returnUrl,
    })

    await supabaseAdmin.rpc('log_billing_action', {
      p_user_id: user.id,
      p_action: 'portal_accessed',
      p_entity_type: 'subscription',
      p_entity_id: null,
      p_old_data: null,
      p_new_data: {
        session_id: session.id,
        customer_id: subscription.stripe_customer_id,
      },
      p_metadata: {
        function: 'billing-create-portal',
        ip: getTrustedClientIp(req),
      },
    })

    return new Response(
      JSON.stringify({ url: session.url }),
      { status: 200, headers: getAllSecurityHeaders(ALLOWED_METHODS, req) }
    )
  } catch (error) {
    console.error('Error in billing-create-portal:', error)
    return errorResponse('Internal server error', 500, error)
  }
})
