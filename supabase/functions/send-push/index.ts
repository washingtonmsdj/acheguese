/**
 * Send Push Edge Function
 *
 * Sends push notification to user via Firebase Cloud Messaging.
 *
 * Rate Limit: 100 requests per minute
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { requireOperationalAccount } from '../_shared/accountOperational.ts';
import { quietHoursRetry } from '../_shared/quietHours.ts';
import { validateBody, sendPushSchema, validationErrorResponse, type SendPushBody } from '../_shared/validation.ts';
import {
  errorResponse,
  getAllSecurityHeaders,
  rateLimitMiddleware,
  readJsonBody,
  requireHttpMethod,
} from '../_shared/security.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const FIREBASE_SERVICE_ACCOUNT = Deno.env.get('FIREBASE_SERVICE_ACCOUNT');
const FIREBASE_PROJECT_ID = Deno.env.get('FIREBASE_PROJECT_ID');
const ALLOWED_METHODS = 'POST, OPTIONS';

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 204, headers: getAllSecurityHeaders(ALLOWED_METHODS, req) });
  }

  const methodError = requireHttpMethod(req, ['POST'], ALLOWED_METHODS);
  if (methodError) return methodError;

  const rateLimitResponse = await rateLimitMiddleware(req, 100, 60000);
  if (rateLimitResponse) return rateLimitResponse;

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return errorResponse('Missing authorization header', 401);
    }

    const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await authClient.auth.getUser(token);

    if (authError || !user) {
      return errorResponse('Invalid token', 401);
    }

    const accountOperationalError = await requireOperationalAccount(
      supabase,
      user.id,
      req,
      ALLOWED_METHODS,
    );
    if (accountOperationalError) return accountOperationalError;

    const rawBody = await readJsonBody<SendPushBody>(req, {
      maxBytes: 16_000,
      methods: ALLOWED_METHODS,
    });
    if (!rawBody.ok) return rawBody.response;

    const validation = validateBody<SendPushBody>(rawBody.data, sendPushSchema);
    if (!validation.ok) {
      return validationErrorResponse(validation.errors, ALLOWED_METHODS, req);
    }
    const { userId, notification } = validation.data!;

    if (user.id !== userId) {
      return errorResponse('Cannot send push notification for another user', 403);
    }

    if (!notification.title || !notification.body) {
      return errorResponse('Missing required fields: notification.title, notification.body', 400);
    }

    const { data: preferences } = await supabase
      .from('notification_preferences')
      .select('*')
      .eq('user_id', userId)
      .single();

    if (preferences && !preferences.push_enabled) {
      return errorResponse('Push notifications disabled by user', 403);
    }

    const quietRetry = quietHoursRetry(preferences);
    if (quietRetry) {
      // 403 mantido (contrato existente), mas com Retry-After: quiet
      // hours é adiamento, não recusa definitiva — a fila reagenda
      // para retry_at em vez de descartar ou martelar.
      return new Response(
        JSON.stringify({
          error: 'User is in quiet hours',
          code: 'quiet_hours',
          retry_after: quietRetry.retryAfterSeconds,
          retryAfter: quietRetry.retryAfterSeconds,
          retry_at: quietRetry.retryAt,
        }),
        {
          status: 403,
          headers: {
            ...getAllSecurityHeaders(ALLOWED_METHODS, req),
            'Retry-After': String(quietRetry.retryAfterSeconds),
          },
        },
      );
    }

    const { data: subscriptions, error: subsError } = await supabase
      .from('push_subscriptions')
      .select('*')
      .eq('user_id', userId)
      .eq('is_active', true);

    if (subsError || !subscriptions || subscriptions.length === 0) {
      return errorResponse('No active push subscriptions found', 404);
    }

    let successCount = 0;
    let failureCount = 0;
    const errors: string[] = [];

    if (!FIREBASE_PROJECT_ID || !FIREBASE_SERVICE_ACCOUNT) {
      return errorResponse('Firebase push provider is not configured', 503);
    }

    try {
      const serviceAccount = JSON.parse(FIREBASE_SERVICE_ACCOUNT);

      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion: await createJWT(serviceAccount),
        }),
      });

      if (!tokenResponse.ok) {
        throw new Error(`Failed to authorize Firebase provider: ${tokenResponse.status}`);
      }

      const { access_token } = await tokenResponse.json();
      if (!access_token) {
        throw new Error('Firebase provider did not return an access token');
      }

      for (const subscription of subscriptions) {
        try {
          const response = await fetch(
            `https://fcm.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/messages:send`,
            {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${access_token}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                message: {
                  token: subscription.endpoint.split('/').pop(),
                  notification: {
                    title: notification.title,
                    body: notification.body,
                    image: notification.image,
                  },
                  data: notification.data || {},
                  webpush: {
                    headers: {
                      Urgency: 'high',
                    },
                    notification: {
                      icon: notification.icon || '/icon-192x192.png',
                      badge: notification.badge || '/badge-72x72.png',
                      tag: notification.tag,
                      requireInteraction: notification.requireInteraction,
                    },
                  },
                },
              }),
            }
          );

          if (response.ok) {
            successCount++;
            await supabase
              .from('push_subscriptions')
              .update({ last_used_at: new Date().toISOString() })
              .eq('id', subscription.id);
          } else {
            failureCount++;
            const errorData = await response.json();
            errors.push(`Subscription ${subscription.id}: ${errorData.error?.message || 'Unknown error'}`);
          }
        } catch (error) {
          failureCount++;
          errors.push(`Subscription ${subscription.id}: ${String(error)}`);
        }
      }
    } catch (error) {
      console.error('Error with FCM v1 API:', error);
      throw error;
    }

    async function createJWT(serviceAccount: { client_email: string; private_key: string }): Promise<string> {
      const header = { alg: 'RS256', typ: 'JWT' };

      const now = Math.floor(Date.now() / 1000);
      const payload = {
        iss: serviceAccount.client_email,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: 'https://oauth2.googleapis.com/token',
        exp: now + 3600,
        iat: now,
      };

      const base64url = (input: string): string =>
        btoa(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

      const encodedHeader = base64url(JSON.stringify(header));
      const encodedPayload = base64url(JSON.stringify(payload));
      const signingInput = `${encodedHeader}.${encodedPayload}`;

      const signature = await signRS256(signingInput, serviceAccount.private_key);
      return `${signingInput}.${signature}`;
    }

    async function signRS256(data: string, pemPrivateKey: string): Promise<string> {
      const pemBody = pemPrivateKey
        .replace(/-----BEGIN PRIVATE KEY-----/, '')
        .replace(/-----END PRIVATE KEY-----/, '')
        .replace(/\s+/g, '');

      const derBuffer = Uint8Array.from(atob(pemBody), (c) => c.charCodeAt(0));

      const cryptoKey = await crypto.subtle.importKey(
        'pkcs8',
        derBuffer,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['sign'],
      );

      const encoder = new TextEncoder();
      const signatureBuffer = await crypto.subtle.sign(
        'RSASSA-PKCS1-v1_5',
        cryptoKey,
        encoder.encode(data),
      );

      const signatureBytes = new Uint8Array(signatureBuffer);
      const base64 = btoa(String.fromCharCode(...signatureBytes));
      return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: `Sent to ${successCount} device(s)`,
        successCount,
        failureCount,
        errors: errors.length > 0 ? errors : undefined,
      }),
      {
        status: 200,
        headers: getAllSecurityHeaders(ALLOWED_METHODS, req),
      }
    );
  } catch (error) {
    console.error('Exception in send-push function:', error);
    return errorResponse('Internal server error', 500, error);
  }
});
