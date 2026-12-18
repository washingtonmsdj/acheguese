/**
 * Email Service
 *
 * Self-email delivery facade for authenticated users. The browser never sends
 * email on behalf of another account; `send-email` revalidates both user id and
 * recipient in the Edge Function.
 */

import { logger } from '@/shared/utils/logger';
import { formatCurrencyFromCents } from '@/shared/utils/currency';
import {
  readSupabaseFunctionHttpErrorBody,
  resolveSupabaseFunctionErrorMessage,
  supabase,
} from '@/integrations/supabase';
import {
  parseRetryAfterSeconds,
  quietHoursRetryMessage,
  retryAfterMessage,
} from '../utils/pushRetryAfter';
import { buildPublicAbsoluteUrl } from '@/shared/config/publicAppOrigin';
import { ACCOUNT_PATHS } from '@/core/routing/config/account';
import { isValidUUID } from '@/shared/utils/validation';
import { isSessionOwner } from '../utils/sessionOwner';

export interface EmailTemplate {
  subject: string;
  html: string;
  text?: string;
}

export interface SendEmailParams {
  to: string;
  template: EmailTemplate;
  userId: string;
  category?: 'transactional' | 'social' | 'system' | 'marketing';
}

// Espelha public.email_logs da linhagem (20260418170001): a tabela nao tem
// sent_at, recipient_email nem category -- o registro do envio e created_at
// e o destinatario e a coluna email (correcao da onda 15, restaurada).
export interface EmailLog {
  id: string;
  user_id: string | null;
  email: string;
  subject: string;
  template: string;
  status: 'sent' | 'failed' | 'bounced';
  error_message: string | null;
  created_at: string;
}

export interface EmailDeliveryReceipt {
  success: true;
  emailId: string;
}

/** Janela do histórico de e-mails exibida na conta. */
export const EMAIL_LOGS_PAGE_SIZE = 50;

export interface EmailLogsPage {
  logs: EmailLog[];
  /** Há registros anteriores fora da janela — truncamento nunca silencioso. */
  hasMore: boolean;
}

/**
 * Falha de envio com o tempo de espera preservado: rate limit (429) e
 * horário silencioso (403 quiet_hours) devolvem retry_after/retry_at e a
 * UI pode contar regressivamente em vez de mostrar erro genérico em inglês.
 */
export class EmailDeliveryError extends Error {
  readonly retryAfterSeconds: number | null;
  readonly code: string | null;

  constructor(
    message: string,
    options: { retryAfterSeconds?: number | null; code?: string | null } = {},
  ) {
    super(message);
    this.name = 'EmailDeliveryError';
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
    this.code = options.code ?? null;
  }
}

/*
 * Email clients cannot consume the runtime CSS custom properties from
 * `src/index.css`, so the HTML projection keeps the canonical brand references
 * literal and is covered by the visual-SSOT validator. Do not invent a second
 * palette here: when a canonical brand primitive changes, update the source
 * token and this compiled email projection together.
 */
const EMAIL_BRAND = {
  petroleum: '#123E3D',
  solar: '#F3CB4C',
  ivory: '#FAFBF7',
  text: '#203534',
  textSecondary: '#61736C',
  surface: '#FFFFFF',
  border: '#D6DFDA',
  surfaceRaised: '#F6F8F3',
} as const;

const EMAIL_FONT_STACK = "'Plus Jakarta Sans', Arial, Helvetica, sans-serif";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function requireHttpsUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') throw new Error('unsupported protocol');
    return url.toString();
  } catch {
    throw new Error('URL externa invalida para o email');
  }
}

function renderEmailDocument(
  title: string,
  bodyHtml: string,
  cta?: { label: string; href: string },
): string {
  const safeTitle = escapeHtml(title);
  const ctaHtml = cta
    ? `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="margin-top:28px"><tr><td bgcolor="${EMAIL_BRAND.petroleum}" align="center" style="background-color:${EMAIL_BRAND.petroleum};border-radius:12px"><a href="${escapeHtml(cta.href)}" style="display:inline-block;padding-top:13px;padding-right:22px;padding-bottom:13px;padding-left:22px;font-family:${EMAIL_FONT_STACK};font-size:15px;line-height:22px;font-weight:700;color:${EMAIL_BRAND.surface};text-decoration:none;border-radius:12px">${escapeHtml(cta.label)}</a></td></tr></table>`
    : '';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>${safeTitle}</title>
</head>
<body style="margin:0;background-color:${EMAIL_BRAND.ivory};font-family:${EMAIL_FONT_STACK}">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="width:100%;background-color:${EMAIL_BRAND.ivory}">
    <tr>
      <td align="center" style="padding-top:32px;padding-right:16px;padding-bottom:32px;padding-left:16px">
        <table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="width:100%;max-width:600px">
          <tr>
            <td bgcolor="${EMAIL_BRAND.petroleum}" style="background-color:${EMAIL_BRAND.petroleum};border-top-left-radius:20px;border-top-right-radius:20px;padding-top:20px;padding-right:28px;padding-bottom:20px;padding-left:28px;font-family:${EMAIL_FONT_STACK};font-size:22px;line-height:28px;font-weight:800;color:${EMAIL_BRAND.ivory};letter-spacing:-0.7px">
              achegue-se<span style="color:${EMAIL_BRAND.solar}">.</span>
            </td>
          </tr>
          <tr>
            <td bgcolor="${EMAIL_BRAND.surface}" style="background-color:${EMAIL_BRAND.surface};border-right:1px solid ${EMAIL_BRAND.border};border-left:1px solid ${EMAIL_BRAND.border};padding-top:34px;padding-right:34px;padding-bottom:34px;padding-left:34px;font-family:${EMAIL_FONT_STACK};font-size:15px;line-height:24px;color:${EMAIL_BRAND.text}">
              <table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" style="width:100%;margin-bottom:14px">
                <tr>
                  <td width="30" valign="middle" style="width:30px">
                    <table width="20" cellpadding="0" cellspacing="0" border="0" role="presentation" style="width:20px"><tr><td bgcolor="${EMAIL_BRAND.solar}" style="width:20px;height:5px;border-radius:999px;background-color:${EMAIL_BRAND.solar};font-size:1px;line-height:1px;color:${EMAIL_BRAND.solar}">&nbsp;</td></tr></table>
                  </td>
                  <td valign="middle" style="font-family:${EMAIL_FONT_STACK};font-size:11px;line-height:16px;font-weight:700;color:${EMAIL_BRAND.textSecondary};letter-spacing:0.9px;text-transform:uppercase">Achegue-se</td>
                </tr>
              </table>
              <h1 style="margin-top:0;margin-right:0;margin-bottom:18px;margin-left:0;font-family:${EMAIL_FONT_STACK};font-size:26px;line-height:33px;font-weight:800;color:${EMAIL_BRAND.text};letter-spacing:-0.6px">${safeTitle}</h1>
              <div style="font-family:${EMAIL_FONT_STACK};font-size:15px;line-height:24px;font-weight:400;color:${EMAIL_BRAND.textSecondary}">${bodyHtml}</div>
              ${ctaHtml}
            </td>
          </tr>
          <tr>
            <td bgcolor="${EMAIL_BRAND.surfaceRaised}" style="background-color:${EMAIL_BRAND.surfaceRaised};border-right:1px solid ${EMAIL_BRAND.border};border-bottom:1px solid ${EMAIL_BRAND.border};border-left:1px solid ${EMAIL_BRAND.border};border-bottom-left-radius:20px;border-bottom-right-radius:20px;padding-top:18px;padding-right:34px;padding-bottom:20px;padding-left:34px;font-family:${EMAIL_FONT_STACK};font-size:12px;line-height:18px;font-weight:500;color:${EMAIL_BRAND.textSecondary}">
              Achegue-se · acheguese.com.br
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export class EmailService {
  /**
   * Sends an authenticated self-email and requires an authoritative provider
   * receipt from the Edge Function. Any non-2xx or malformed 2xx response fails.
   */
  static async sendEmail(params: SendEmailParams): Promise<EmailDeliveryReceipt> {
    if (!(await isSessionOwner(params.userId))) {
      logger.error('Email delivery owner mismatch', { userId: params.userId });
      throw new EmailDeliveryError('Nao foi possivel enviar o email.');
    }

    const { data, error } = await supabase.functions.invoke('send-email', {
      body: {
        to: params.to,
        subject: params.template.subject,
        html: params.template.html,
        text: params.template.text,
        userId: params.userId,
        category: params.category || 'transactional',
      },
    });

    if (error) {
      const payload = await readSupabaseFunctionHttpErrorBody(error);
      const retryAfterSeconds = parseRetryAfterSeconds(payload);
      const code =
        isRecord(payload) && typeof payload.code === 'string'
          ? payload.code
          : null;
      if (retryAfterSeconds !== null) {
        const message =
          code === 'quiet_hours'
            ? quietHoursRetryMessage(retryAfterSeconds)
            : retryAfterMessage(retryAfterSeconds);
        logger.error('Error sending email:', { message, code });
        throw new EmailDeliveryError(message, { retryAfterSeconds, code });
      }
      const message =
        (await resolveSupabaseFunctionErrorMessage(error)) ??
        'Nao foi possivel enviar o email.';
      logger.error('Error sending email:', { message });
      throw new EmailDeliveryError(message, { code });
    }

    if (
      !isRecord(data) ||
      data.success !== true ||
      typeof data.emailId !== 'string' ||
      !data.emailId.trim()
    ) {
      logger.error('Invalid email delivery acknowledgement', {
        userId: params.userId,
      });
      throw new Error('Resposta invalida do servico de email.');
    }

    return { success: true, emailId: data.emailId };
  }

  static async sendWelcomeEmail(
    userId: string,
    email: string,
    name: string,
  ): Promise<void> {
    await this.sendEmail({
      to: email,
      userId,
      category: 'transactional',
      template: this.getWelcomeEmailTemplate(name),
    });
  }

  /**
   * MFA confirmation deliberately excludes backup codes. Recovery material must
   * remain inside the secure MFA setup flow and must not be copied to email.
   */
  static async sendMFASetupConfirmationEmail(
    userId: string,
    email: string,
  ): Promise<void> {
    await this.sendEmail({
      to: email,
      userId,
      category: 'system',
      template: this.getMFASetupConfirmationTemplate(),
    });
  }

  static async sendNewDeviceLoginEmail(
    userId: string,
    email: string,
    device: {
      name: string;
      location: string;
      ip: string;
      timestamp: string;
    },
  ): Promise<void> {
    await this.sendEmail({
      to: email,
      userId,
      category: 'system',
      template: this.getNewDeviceLoginTemplate(device),
    });
  }

  static async sendPaymentConfirmationEmail(
    userId: string,
    email: string,
    payment: {
      amount: number;
      currency: string;
      plan: string;
      invoiceUrl: string;
      nextBillingDate: string;
    },
  ): Promise<void> {
    await this.sendEmail({
      to: email,
      userId,
      category: 'transactional',
      template: this.getPaymentConfirmationTemplate(payment),
    });
  }

  static async sendSubscriptionExpiringEmail(
    userId: string,
    email: string,
    expiresAt: Date,
    plan: string,
  ): Promise<void> {
    await this.sendEmail({
      to: email,
      userId,
      category: 'system',
      template: this.getSubscriptionExpiringTemplate(expiresAt, plan),
    });
  }

  static async sendSecurityAlertEmail(
    userId: string,
    email: string,
    alert: {
      type: string;
      description: string;
      timestamp: string;
      action: string;
    },
  ): Promise<void> {
    await this.sendEmail({
      to: email,
      userId,
      category: 'system',
      template: this.getSecurityAlertTemplate(alert),
    });
  }

  static async getEmailLogsPage(userId: string): Promise<EmailLogsPage> {
    // Sonda uma linha além da janela: sem ela, "50 registros" é
    // indistinguível de histórico truncado e a UI chamava a janela de
    // total. A linha extra nunca é exibida, só prova que há anteriores.
    const { data, error } = await supabase
      .from('email_logs')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(EMAIL_LOGS_PAGE_SIZE + 1);

    if (error) {
      logger.error('Error fetching email logs:', error);
      throw error;
    }

    // Payload nulo nao e historico vazio: select legitimo devolve [];
    // null sem erro e resposta invalida e sobe como erro (onda 292B).
    if (!Array.isArray(data)) {
      const invalid = new Error("Resposta inválida ao carregar histórico de e-mails");
      logger.error('Error fetching email logs:', invalid);
      throw invalid;
    }
    // Amarra de dono (onda 312B): log de outra conta (ou sem dono/id
    // válido) não entra no histórico desta conta; é erro, não dado.
    if (
      !(data as EmailLog[]).every(
        (row) =>
          typeof row?.user_id === 'string' &&
          row.user_id.toLowerCase() === userId.toLowerCase() &&
          isValidUUID(row.id),
      )
    ) {
      logger.error('Email log list owner binding mismatch');
      throw new Error('Resposta inválida ao carregar histórico de e-mails.');
    }
    const rows = data as EmailLog[];
    return {
      logs: rows.slice(0, EMAIL_LOGS_PAGE_SIZE),
      hasMore: rows.length > EMAIL_LOGS_PAGE_SIZE,
    };
  }

  static async getEmailLogs(userId: string): Promise<EmailLog[]> {
    return (await this.getEmailLogsPage(userId)).logs;
  }

  private static getWelcomeEmailTemplate(name: string): EmailTemplate {
    const accountUrl = buildPublicAbsoluteUrl(ACCOUNT_PATHS.home);
    const safeName = escapeHtml(name.trim() || 'Olá');
    return {
      subject: 'Bem-vindo ao Achegue-se',
      html: renderEmailDocument(
        'Bem-vindo ao Achegue-se',
        `<p>Olá, <strong>${safeName}</strong>.</p><p>Sua conta está pronta. Complete seu perfil, escolha seu território e encontre empresas por Busca, Mapa e Perto de mim.</p>`,
        { label: 'Abrir minha conta', href: accountUrl },
      ),
      text: `Olá, ${name.trim() || 'tudo bem'}?\n\nSua conta no Achegue-se está pronta.\n\nAcesse: ${accountUrl}`,
    };
  }

  private static getMFASetupConfirmationTemplate(): EmailTemplate {
    const securityUrl = buildPublicAbsoluteUrl(ACCOUNT_PATHS.mfa);
    return {
      subject: 'Autenticação de dois fatores ativada',
      html: renderEmailDocument(
        'Autenticação de dois fatores ativada',
        '<p>A autenticação de dois fatores foi ativada na sua conta.</p><p>Se você não realizou essa alteração, revise imediatamente as configurações de segurança e as sessões ativas.</p><p>Seus códigos de recuperação não são enviados por e-mail.</p>',
        { label: 'Revisar segurança', href: securityUrl },
      ),
      text: `A autenticação de dois fatores foi ativada na sua conta. Seus códigos de recuperação não são enviados por e-mail.\n\nRevisar segurança: ${securityUrl}`,
    };
  }

  private static getNewDeviceLoginTemplate(device: {
    name: string;
    location: string;
    ip: string;
    timestamp: string;
  }): EmailTemplate {
    const securityUrl = buildPublicAbsoluteUrl(ACCOUNT_PATHS.security);
    return {
      subject: 'Novo login detectado',
      html: renderEmailDocument(
        'Novo login detectado',
        `<p>Detectamos um login em um novo dispositivo.</p>
<ul>
<li><strong>Dispositivo:</strong> ${escapeHtml(device.name)}</li>
<li><strong>Localização:</strong> ${escapeHtml(device.location)}</li>
<li><strong>IP:</strong> ${escapeHtml(device.ip)}</li>
<li><strong>Data/Hora:</strong> ${escapeHtml(device.timestamp)}</li>
</ul>
<p>Se você não reconhece esse acesso, altere sua senha e revise suas sessões.</p>`,
        { label: 'Revisar sessões', href: securityUrl },
      ),
      text: `Novo login detectado\n\nDispositivo: ${device.name}\nLocalização: ${device.location}\nIP: ${device.ip}\nData/Hora: ${device.timestamp}\n\nRevisar sessões: ${securityUrl}`,
    };
  }

  private static getPaymentConfirmationTemplate(payment: {
    amount: number;
    currency: string;
    plan: string;
    invoiceUrl: string;
    nextBillingDate: string;
  }): EmailTemplate {
    const invoiceUrl = requireHttpsUrl(payment.invoiceUrl);
    const formattedAmount = formatCurrencyFromCents(
      payment.amount,
      payment.currency,
    );
    if (formattedAmount === null) {
      throw new Error('Valor de pagamento inválido para confirmação.');
    }

    return {
      subject: 'Pagamento confirmado',
      html: renderEmailDocument(
        'Pagamento confirmado',
        `<p>Seu pagamento foi processado com sucesso.</p>
<ul>
<li><strong>Plano:</strong> ${escapeHtml(payment.plan)}</li>
<li><strong>Valor:</strong> ${escapeHtml(formattedAmount)}</li>
<li><strong>Próxima cobrança:</strong> ${escapeHtml(payment.nextBillingDate)}</li>
</ul>`,
        { label: 'Ver fatura', href: invoiceUrl },
      ),
      text: `Pagamento confirmado\n\nPlano: ${payment.plan}\nValor: ${formattedAmount}\nPróxima cobrança: ${payment.nextBillingDate}\n\nFatura: ${invoiceUrl}`,
    };
  }

  private static getSubscriptionExpiringTemplate(
    expiresAt: Date,
    plan: string,
  ): EmailTemplate {
    const daysLeft = Math.max(
      0,
      Math.ceil((expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
    );
    const renewalUrl = buildPublicAbsoluteUrl('/planos');
    const expiresLabel = expiresAt.toLocaleDateString('pt-BR');

    return {
      subject: `Sua assinatura expira em ${daysLeft} dias`,
      html: renderEmailDocument(
        'Assinatura próxima do vencimento',
        `<p>Seu plano <strong>${escapeHtml(plan)}</strong> expira em <strong>${daysLeft} dias</strong>, em ${escapeHtml(expiresLabel)}.</p><p>Se quiser manter os recursos do plano, revise sua assinatura antes do vencimento.</p>`,
        { label: 'Revisar planos', href: renewalUrl },
      ),
      text: `Seu plano ${plan} expira em ${daysLeft} dias, em ${expiresLabel}.\n\nRevisar planos: ${renewalUrl}`,
    };
  }

  private static getSecurityAlertTemplate(alert: {
    type: string;
    description: string;
    timestamp: string;
    action: string;
  }): EmailTemplate {
    const securityUrl = buildPublicAbsoluteUrl(ACCOUNT_PATHS.security);
    return {
      subject: 'Alerta de segurança',
      html: renderEmailDocument(
        'Alerta de segurança',
        `<p><strong>Tipo:</strong> ${escapeHtml(alert.type)}</p>
<p><strong>Descrição:</strong> ${escapeHtml(alert.description)}</p>
<p><strong>Data/Hora:</strong> ${escapeHtml(alert.timestamp)}</p>
<p><strong>Ação recomendada:</strong> ${escapeHtml(alert.action)}</p>`,
        { label: 'Revisar segurança', href: securityUrl },
      ),
      text: `Alerta de segurança\n\nTipo: ${alert.type}\nDescrição: ${alert.description}\nData/Hora: ${alert.timestamp}\nAção recomendada: ${alert.action}\n\nRevisar segurança: ${securityUrl}`,
    };
  }
}
