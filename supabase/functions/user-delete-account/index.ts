/**
 * User Delete Account - Edge Function
 *
 * Implementa direito ao esquecimento (Art. 18 LGPD).
 * Realiza soft-delete imediato + agendamento de purge em 30 dias.
 *
 * @version 1.1.0
 * @lgpd Art. 18, VI - Direito de eliminação dos dados
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  getAllSecurityHeaders,
  rateLimitMiddleware,
  errorResponse,
  auditLog,
  getAuditInfo,
  readJsonBody,
  requireHttpMethod,
} from "../_shared/security.ts";
import { deleteAccountSchema, validateBody, type DeleteAccountBody } from "../_shared/validation.ts";

const ALLOWED_METHODS = 'POST, OPTIONS';

function responseHeaders(req: Request): Record<string, string> {
  return getAllSecurityHeaders(ALLOWED_METHODS, req);
}

/** Extrai mensagem de erro de forma type-safe */
function toErrorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 204, headers: responseHeaders(req) });
  }

  const methodError = requireHttpMethod(req, ['POST'], ALLOWED_METHODS);
  if (methodError) return methodError;

  // Rate limit: 3 tentativas por dia
  const rateLimitResponse = await rateLimitMiddleware(req, 3, 24 * 60 * 60 * 1000);
  if (rateLimitResponse) return rateLimitResponse;

  try {
    // Parse request body
    const rawBody = await readJsonBody<DeleteAccountBody>(req, {
      maxBytes: 4096,
      methods: ALLOWED_METHODS,
    });
    if (!rawBody.ok) return rawBody.response;

    const validation = validateBody<DeleteAccountBody>(rawBody.data, deleteAccountSchema);
    if (!validation.ok) {
      return new Response(
        JSON.stringify({ error: 'Validation failed', details: validation.errors }),
        { status: 400, headers: responseHeaders(req) },
      );
    }

    const body = validation.data!;

    if (!body.confirmation) {
      return errorResponse('Confirmation required to delete account', 400);
    }

    // Get JWT from request
    const authHeader = req.headers.get('authorization');
    if (!authHeader) {
      return errorResponse('Unauthorized', 401);
    }

    const jwt = authHeader.replace('Bearer ', '');

    // Initialize Supabase clients
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Client com JWT do usuário + anon key (respeita RLS — apenas para verificar o token)
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Service role client (para operações administrativas que bypassam RLS)
    const serviceClient = createClient(supabaseUrl, supabaseServiceKey);

    // Verify user
    const { data: { user }, error: userError } = await userClient.auth.getUser(jwt);
    if (userError || !user) {
      return errorResponse('Invalid token', 401);
    }

    const userId = user.id;
    const userEmail = user.email;
    const { data: profilesForDeletion } = await serviceClient
      .from('profiles')
      .select('id')
      .eq('user_id', userId);
    const profileIds = (profilesForDeletion ?? [])
      .map((profile) => profile.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0);

    // Verificar se usuário é admin - não permitir exclusão de admins
    const { data: isAdmin } = await serviceClient.rpc('is_admin', { _user_id: userId });
    if (isAdmin) {
      return errorResponse('Admin accounts cannot be deleted via self-service. Contact DPO.', 403);
    }

    // Verificar se tem empresas ativas (owner): a tabela real é
    // business_data e a posse é o profile_id do dono.
    const { data: activeBusinesses } = profileIds.length
      ? await serviceClient
          .from('business_data')
          .select('id, business_name')
          .in('profile_id', profileIds)
          .eq('status', 'active')
      : { data: null };

    if (activeBusinesses && activeBusinesses.length > 0) {
      return new Response(
        JSON.stringify({
          error: 'Active businesses found',
          message: 'You must transfer or close your businesses before deleting your account',
          businesses: activeBusinesses.map(b => ({ id: b.id, name: b.business_name })),
        }),
        { status: 409, headers: responseHeaders(req) }
      );
    }

    // Verificar corridas abertas do passageiro: a coluna real é
    // passenger_profile_id (profile, não user) e os estados são os
    // não-finais da máquina de estados canônica (RideStateMachine:
    // FINAL_STATES = completed, cancelled_by_passenger,
    // cancelled_by_driver, expired, failed).
    const { data: pendingRides } = profileIds.length
      ? await serviceClient
          .from('ride_requests')
          .select('id, status')
          .in('passenger_profile_id', profileIds)
          .in('status', [
            'requested', 'searching_driver', 'driver_assigned', 'driver_accepted',
            'driver_arriving', 'passenger_boarded', 'in_progress',
            'pickup_confirmed', 'in_delivery', 'delivered', 'failed_delivery',
          ])
      : { data: null };

    if (pendingRides && pendingRides.length > 0) {
      return new Response(
        JSON.stringify({
          error: 'Pending rides found',
          message: 'You must complete or cancel pending rides before deleting your account',
          rides: pendingRides,
        }),
        { status: 409, headers: responseHeaders(req) }
      );
    }

    // Log audit
    const auditInfo = getAuditInfo(req);
    auditLog({
      timestamp: new Date().toISOString(),
      userId,
      action: 'ACCOUNT_DELETION_REQUESTED',
      resource: 'user_delete_account',
      status: 'success',
      details: { reason: body.reason, export_first: body.export_first },
      ...auditInfo,
    });

    // Registrar acesso a PII
    await serviceClient.rpc('log_pii_access', {
      p_subject_user_id: userId,
      p_table_name: 'user_account',
      p_record_id: userId,
      p_operation: 'DELETE',
      p_reason: `LGPD Art. 18, VI - Exclusão de dados. Motivo: ${body.reason || 'Não informado'}`,
      p_reason_category: 'deletion_request',
      p_data_sample: userEmail ? `${userEmail.slice(0, 2)}***@${userEmail.split('@')[1]}` : null,
      p_source: 'edge:user-delete-account',
    });

    // Calcular data de purge (30 dias)
    const purgeDate = new Date();
    purgeDate.setDate(purgeDate.getDate() + 30);

    // 1. Criar registro de deleção agendada
    const { error: scheduledError } = await serviceClient
      .from('user_deletion_schedule')
      .upsert({
        user_id: userId,
        requested_at: new Date().toISOString(),
        scheduled_purge_at: purgeDate.toISOString(),
        reason: body.reason,
        status: 'scheduled',
        export_requested: body.export_first || false,
      }, { onConflict: 'user_id' });

    if (scheduledError) {
      console.error('[user-delete-account] Failed to schedule deletion:', scheduledError);
    }

    // 2. Soft-delete em todas as tabelas principais
    const deletionResults: Record<string, { success: boolean; count?: number; error?: string }> = {};

    // 2.1 Profile
    try {
      const { error } = await serviceClient
        .from('profiles')
        .update({
          // profiles não tem coluna de exclusão nem de documento: o
          // soft-delete é is_active = false + anonimização dos campos
          // reais do perfil.
          is_active: false,
          display_name: '[Deletado]',
          avatar_url: null,
          bio: null,
          phone: null,
          slug: `deleted-${userId.slice(0, 8)}`,
        })
        .eq('user_id', userId);
      deletionResults.profile = { success: !error, error: error?.message };
    } catch (e: unknown) {
      deletionResults.profile = { success: false, error: toErrorMessage(e) };
    }

    // 2.2 Revogar roles
    try {
      const { error } = await serviceClient
        .from('user_roles')
        .update({
          revoked_at: new Date().toISOString(),
          revoked_by: userId,
          // user_roles: a revogação é is_active = false.
          is_active: false,
        })
        .eq('user_id', userId)
        .is('revoked_at', null);
      deletionResults.roles = { success: !error, error: error?.message };
    } catch (e: unknown) {
      deletionResults.roles = { success: false, error: toErrorMessage(e) };
    }

    // 2.3 Anonimizar addresses
    try {
      const { data: addresses } = await serviceClient
        .from('user_residences')
        .select('address_id')
        .eq('user_id', userId);
      
      for (const addr of addresses || []) {
        await serviceClient
          .from('addresses')
          .update({
            street: '[REMOVIDO]',
            number: '0',
            complement: null,
            postal_code: '00000-000',
            // addresses não tem coluna de bairro nem de exclusão: o
            // bairro vive em metadata. Anonimiza também as coordenadas,
            // que são localização precisa (PII).
            latitude: null,
            longitude: null,
          })
          .eq('id', addr.address_id);
      }
      deletionResults.addresses = { success: true, count: addresses?.length };
    } catch (e: unknown) {
      deletionResults.addresses = { success: false, error: toErrorMessage(e) };
    }

    // 2.4 Anonimizar messages
    try {
      const { error } = await serviceClient
        .from('messages')
        .update({
          // messages: o texto vive em text e o autor é
          // sender_profile_id (profile, não user).
          text: '[Mensagem removida - usuário deletado]',
        })
        .in('sender_profile_id', profileIds);
      deletionResults.messages = { success: !error, error: error?.message };
    } catch (e: unknown) {
      deletionResults.messages = { success: false, error: toErrorMessage(e) };
    }

    // 2.5 Remover posts canonicos e anonimizar Q&A
    try {
      if (!profileIds.length) {
        deletionResults.posts = { success: true, count: 0 };
        deletionResults.community_questions = { success: true, count: 0 };
        deletionResults.question_answers = { success: true, count: 0 };
      } else {
        const removedAt = new Date().toISOString();
        const { error } = await serviceClient
          .from('posts')
          .update({
            content: '[Conteudo removido - usuario deletado]',
            image_url: null,
            video_url: null,
            images: [],
            is_hidden: true,
            is_published: false,
            is_removed: true,
            removed_at: removedAt,
            removed_by: null,
            removed_reason: 'account_deleted',
          })
          .in('author_profile_id', profileIds);
        deletionResults.posts = { success: !error, error: error?.message };

        const { error: questionsError } = await serviceClient
          .from('community_questions')
          .update({
            title: '[Pergunta removida]',
            description: '[Conteudo removido - usuario deletado]',
            content: '[Conteudo removido - usuario deletado]',
            tags: [],
          })
          .in('author_profile_id', profileIds);
        deletionResults.community_questions = { success: !questionsError, error: questionsError?.message };

        const { error: answersError } = await serviceClient
          .from('question_answers')
          .update({
            content: '[Conteudo removido - usuario deletado]',
          })
          .in('author_profile_id', profileIds);
        deletionResults.question_answers = { success: !answersError, error: answersError?.message };
      }
    } catch (e: unknown) {
      deletionResults.posts = { success: false, error: toErrorMessage(e) };
      deletionResults.community_questions = { success: false, error: toErrorMessage(e) };
      deletionResults.question_answers = { success: false, error: toErrorMessage(e) };
    }

    // 2.6 Anonimizar classifieds
    try {
      const { error } = await serviceClient
        .from('classifieds')
        .update({
          title: '[Anúncio removido]',
          description: '[Conteúdo removido - usuário deletado]',
          // classifieds: as fotos vivem em photos (json) e seller_id é
          // o profile do vendedor, não o user_id.
          photos: null,
          status: 'deleted',
        })
        .in('seller_id', profileIds);
      deletionResults.classifieds = { success: !error, error: error?.message };
    } catch (e: unknown) {
      deletionResults.classifieds = { success: false, error: toErrorMessage(e) };
    }

    // 2.7 Cancelar subscriptions
    try {
      const { error } = await serviceClient
        .from('user_subscriptions')
        .update({
          status: 'cancelled',
          // A coluna real é canceled_at; o motivo já fica registrado em
          // user_deletion_schedule.reason e no log final da função.
          canceled_at: new Date().toISOString(),
        })
        .eq('user_id', userId)
        .in('status', ['active', 'trialing', 'past_due']);
      deletionResults.subscriptions = { success: !error, error: error?.message };
    } catch (e: unknown) {
      deletionResults.subscriptions = { success: false, error: toErrorMessage(e) };
    }

    // 2.8 Revogar todos os consentimentos
    try {
      const { error } = await serviceClient
        .from('user_consents')
        .update({
          granted: false,
          revoked_at: new Date().toISOString(),
          revoked_by: userId,
          revoke_reason: 'Account deletion',
        })
        .eq('user_id', userId)
        .is('revoked_at', null);
      deletionResults.consents = { success: !error, error: error?.message };
    } catch (e: unknown) {
      deletionResults.consents = { success: false, error: toErrorMessage(e) };
    }

    // 3. Desativar sessões
    try {
      const { error } = await serviceClient
        .from('user_sessions')
        .update({
          // user_sessions: as colunas reais são is_active e
          // revoked_reason (com d).
          is_active: false,
          revoked_at: new Date().toISOString(),
          revoked_by: userId,
          revoked_reason: 'Account deletion',
        })
        .eq('user_id', userId)
        .eq('is_active', true);
      deletionResults.sessions = { success: !error, error: error?.message };
    } catch (e: unknown) {
      deletionResults.sessions = { success: false, error: toErrorMessage(e) };
    }

    // 4. Marcar auth.user como deletado (não deletar ainda - purge em 30 dias)
    // Note: Não deletamos o auth.user imediatamente para permitir recuperação
    // e manter referências em logs de auditoria
    try {
      const { error } = await serviceClient.auth.admin.updateUserById(userId, {
        user_metadata: {
          ...user.user_metadata,
          account_status: 'scheduled_for_deletion',
          deletion_requested_at: new Date().toISOString(),
          scheduled_purge_at: purgeDate.toISOString(),
          deletion_reason: body.reason,
        },
        // Desabilitar login
        email_confirm: false,
        phone_confirm: false,
      });
      deletionResults.auth_user = { success: !error, error: error?.message };
    } catch (e: unknown) {
      deletionResults.auth_user = { success: false, error: toErrorMessage(e) };
    }

    // 5. Log final
    await serviceClient.from('application_logs').insert({
      level: 'info',
      message: `LGPD: Conta marcada para exclusão - usuário ${userId}`,
      user_id: userId,
      context: {
        // application_logs não tem coluna de origem: ela vai no context.
        source: 'user-delete-account',
        scheduled_purge: purgeDate.toISOString(),
        reason: body.reason,
        results: deletionResults,
      },
    });

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Account scheduled for deletion',
        details: {
          user_id: userId,
          scheduled_purge_at: purgeDate.toISOString(),
          days_until_purge: 30,
          recovery_possible_until: purgeDate.toISOString(),
          deletion_results: deletionResults,
        },
        notice: 'Your account has been scheduled for permanent deletion. You have 30 days to recover your account by contacting support.',
      }, null, 2),
      {
        status: 200,
        headers: responseHeaders(req),
      }
    );

  } catch (error: unknown) {
    console.error('[user-delete-account]', error);
    return errorResponse('Deletion failed', 500, error);
  }
});
