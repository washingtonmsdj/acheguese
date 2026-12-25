/**
 * MFAService
 *
 * Serviço para gerenciar autenticação multifator (MFA).
 * Supabase Auth é a autoridade dos fatores TOTP; `user_mfa_status` mantém
 * somente metadata/política auxiliar e nunca substitui um fator verificado.
 */

import { logger } from '@/shared/utils/logger';
import { supabase } from '@/integrations/supabase';
import { SessionService } from '@/core/session/services/SessionService';
import { SessionRpcService } from '@/core/session/services/SessionRpcService';

export interface MFAStatus {
  mfaEnabled: boolean;
  mfaMethod: 'totp' | 'sms' | 'email' | null;
  enrolledAt: string | null;
  lastVerifiedAt: string | null;
  /** Compatibilidade de leitura; o projeto não habilita recovery codes no Auth. */
  backupCodesGenerated: boolean;
  backupCodesCount: number;
}

export interface MFAEnrollmentData {
  /** ID autoritativo do fator criado pelo Supabase Auth. */
  factorId: string;
  qrCode: string;
  secret: string;
}

export interface MFAAssurance {
  currentLevel: 'aal1' | 'aal2' | null;
  nextLevel: 'aal1' | 'aal2' | null;
  /** Sessão AAL1 com fator verificado: exige challenge TOTP (step-up). */
  needsStepUp: boolean;
}

export interface MFARequirement {
  // Autoridade única: broker session-rpc (política server-side). Sinais de
  // carência/dispensa do tracker não são inputs de autorização (G42) e não
  // são expostos ao cliente para não virarem dispensa implícita.
  required: boolean;
}

/**
 * Desafio de login pendente: sessão AAL1 cujo próximo nível é AAL2, ou seja,
 * existe fator verificado que ainda não foi desafiado nesta sessão.
 */
export interface MFAChallengeRequirement {
  required: boolean;
  /** Fator TOTP verificado a desafiar; `null` quando não há desafio. */
  factorId: string | null;
}

class MFAService {
  private async reconcilePolicyTracker(): Promise<void> {
    try {
      // Erro/malformação do broker sobe como exceção (SessionRpcService
      // estrito) e é registrado abaixo; nunca vira "MFA não exigido".
      await SessionRpcService.checkMfaRequired();
    } catch (error) {
      logger.error('MFAService.reconcilePolicyTracker', error);
    }
  }

  async checkMFARequired(): Promise<MFARequirement> {
    try {
      const user = await SessionService.getCurrentUser();

      if (!user) {
        return { required: false };
      }

      const required = await SessionRpcService.checkMfaRequired();
      if (typeof required !== 'boolean') {
        throw new Error('session-rpc returned no MFA requirement');
      }

      return { required };
    } catch (error) {
      logger.error('MFAService.checkMFARequired', error);
      throw error;
    }
  }

  /**
   * `mfaEnabled` vem somente de fatores TOTP `verified`. Uma falha ao consultar
   * a autoridade também precisa subir como erro; transformar indisponibilidade
   * em "não ativado" permitiria uma tela de segurança fail-open.
   */
  async getMFAStatus(): Promise<MFAStatus | null> {
    try {
      const user = await SessionService.getCurrentUser();

      if (!user) {
        return null;
      }

      const { data: factorData, error: factorError } =
        await supabase.auth.mfa.listFactors();
      if (factorError || !factorData) {
        throw factorError ?? new Error('Supabase Auth returned no MFA factors payload');
      }

      const hasVerifiedTotp =
        Array.isArray(factorData.totp) &&
        factorData.totp.some((factor) => factor.status === 'verified');

      const { data: policyData, error: policyError } = await supabase
        .from('user_mfa_status')
        .select('enrolled_at,last_verified_at')
        .eq('user_id', user.id)
        .maybeSingle();

      if (policyError) {
        logger.warn('MFAService.getMFAStatus - policy metadata', policyError);
      }

      return {
        mfaEnabled: hasVerifiedTotp,
        mfaMethod: hasVerifiedTotp ? 'totp' : null,
        enrolledAt: policyData?.enrolled_at ?? null,
        lastVerifiedAt: policyData?.last_verified_at ?? null,
        backupCodesGenerated: false,
        backupCodesCount: 0,
      };
    } catch (error) {
      logger.error('MFAService.getMFAStatus', error);
      throw error;
    }
  }

  /**
   * Começa um novo enrollment apenas depois de reconciliar a autoridade real.
   *
   * Um fator TOTP `unverified` pode sobrar quando o usuário fecha a tela antes
   * de confirmar o código. Reabrir a configuração não deve acumular fatores
   * órfãos nem criar um novo segredo ao lado de um fator já verificado.
   *
   * A limpeza acontece somente após ação explícita de iniciar/reiniciar a
   * configuração e falha de forma fechada: se listar ou remover um fator órfão
   * falhar, nenhum novo fator é criado.
   */
  async enrollMFA(): Promise<MFAEnrollmentData> {
    try {
      const { data: factorData, error: factorError } =
        await supabase.auth.mfa.listFactors();
      if (factorError || !factorData) {
        throw factorError ?? new Error('Supabase Auth returned no MFA factors payload');
      }

      const totpFactors = factorData.totp ?? [];
      if (totpFactors.some((factor) => factor.status === 'verified')) {
        throw new Error('A verified TOTP factor already exists');
      }

      const abandonedFactors = totpFactors.filter(
        (factor) => factor.status !== 'verified',
      );
      for (const factor of abandonedFactors) {
        const { error: cleanupError } = await supabase.auth.mfa.unenroll({
          factorId: factor.id,
        });
        if (cleanupError) {
          throw cleanupError;
        }
      }

      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
      });

      if (error) {
        logger.error('MFAService.enrollMFA', error);
        throw error;
      }

      if (!data?.id || !data.totp?.qr_code || !data.totp?.secret) {
        throw new Error('Supabase Auth returned an invalid MFA enrollment');
      }

      return {
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
      };
    } catch (error) {
      // Erro da autoridade nao vira null generico: quem chama precisa
      // distinguir "ja existe fator verificado"/limpeza falhou de
      // indisponibilidade, sem inventar estado.
      logger.error('MFAService.enrollMFA', error);
      throw error;
    }
  }

  /** Único par challenge/verify do cliente (enrollment e step-up). */
  private async challengeAndVerify(factorId: string, code: string): Promise<boolean> {
    const { data, error } = await supabase.auth.mfa.challenge({ factorId });
    if (error || !data?.id) {
      logger.error(
        'MFAService.challengeAndVerify - challenge',
        error ?? new Error('Missing challenge id'),
      );
      return false;
    }
    const { data: verifyData, error: verifyError } =
      await supabase.auth.mfa.verify({
        factorId,
        challengeId: data.id,
        code,
      });
    if (verifyError) {
      // Código errado/expirado é erro esperado do usuário, não falha do sistema.
      logger.warn('MFAService.challengeAndVerify - verify recusado', verifyError);
      return false;
    }
    // Sem erro nao e sucesso: exige a sessao nova devolvida pelo Auth (299).
    if (!verifyData?.access_token || !verifyData.user?.id) {
      logger.error(
        'MFAService.challengeAndVerify - sem prova de sessao',
        new Error('MFA verify returned no session proof'),
      );
      return false;
    }
    return true;
  }

  async verifyAndEnableMFA(factorId: string, code: string): Promise<boolean> {
    try {
      const { data, error } = await supabase.auth.mfa.challenge({ factorId });

      if (error || !data?.id) {
        const failure = error ?? new Error('Missing MFA challenge id');
        logger.error('MFAService.verifyAndEnableMFA - challenge', failure);
        throw failure;
      }

      const { data: verifyData, error: verifyError } =
        await supabase.auth.mfa.verify({
          factorId,
          challengeId: data.id,
          code,
        });

      if (verifyError) {
        logger.error('MFAService.verifyAndEnableMFA - verify', verifyError);
        throw verifyError;
      }
      // Sem erro nao e sucesso: a prova e a sessao nova devolvida pelo Auth.
      if (!verifyData?.access_token || !verifyData.user?.id) {
        throw new Error('MFA verify returned no session proof');
      }

      await this.reconcilePolicyTracker();
      return true;
    } catch (error) {
      logger.error('MFAService.verifyAndEnableMFA', error);
      throw error;
    }
  }

  /**
   * Nível de garantia da sessão atual (SSOT do gate pós-login).
   * Falha de consulta sobe como erro (fail-closed): indisponibilidade
   * nunca equivale a "sem fator verificado".
   */
  async getAssurance(): Promise<MFAAssurance> {
    const { data, error } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !data) {
      throw error ?? new Error('Supabase Auth returned no assurance level');
    }
    const currentLevel = data.currentLevel ?? null;
    const nextLevel = data.nextLevel ?? null;
    return {
      currentLevel,
      nextLevel,
      needsStepUp: currentLevel !== 'aal2' && nextLevel === 'aal2',
    };
  }

  /**
   * Step-up AAL1→AAL2 com o primeiro fator TOTP verificado.
   * Erro ao listar fatores sobe (fail-closed); código recusado retorna
   * `false` sem derrubar a sessão, para nova tentativa com novo challenge.
   */
  async verifyStepUp(code: string): Promise<boolean> {
    const factors = await this.listMFAFactors();
    const verified = factors.find((factor) => factor.status === 'verified');
    if (!verified) {
      throw new Error('No verified TOTP factor available for step-up');
    }
    const ok = await this.challengeAndVerify(verified.id, code);
    if (!ok) return false;
    await this.reconcilePolicyTracker();
    return true;
  }

  async disableMFA(factorId: string): Promise<boolean> {
    try {
      const { data, error } = await supabase.auth.mfa.unenroll({ factorId });

      if (error) {
        logger.error('MFAService.disableMFA', error);
        throw error;
      }
      // A prova e o id do fator removido ser o fator pedido.
      if (data?.id !== factorId) {
        throw new Error('MFA unenroll returned no factor proof');
      }

      await this.reconcilePolicyTracker();
      return true;
    } catch (error) {
      logger.error('MFAService.disableMFA', error);
      throw error;
    }
  }

  /**
   * Decide se a sessão atual precisa desafiar o TOTP antes de usar o app.
   *
   * A autoridade é o AAL do Supabase Auth: `currentLevel=aal1` com
   * `nextLevel=aal2` só acontece quando há fator verificado não desafiado.
   * Sem sessão ou já em AAL2 não há desafio. Qualquer falha de consulta sobe
   * como erro — o gate é fail-closed e nunca trata indisponibilidade como
   * "MFA dispensado".
   */
  async getMFAChallengeRequirement(): Promise<MFAChallengeRequirement> {
    const { data, error } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !data) {
      logger.error('MFAService.getMFAChallengeRequirement', error);
      throw error ?? new Error('Supabase Auth returned no assurance level');
    }

    if (data.currentLevel !== 'aal1' || data.nextLevel !== 'aal2') {
      return { required: false, factorId: null };
    }

    const factors = await this.listMFAFactors();
    const verifiedFactor = factors.find(
      (factor) => factor.status === 'verified',
    );
    if (!verifiedFactor) {
      // AAL promete AAL2 mas nenhum fator verificado foi listado: estado
      // inconsistente da autoridade. Bloquear é a única resposta honesta.
      throw new Error(
        'Sessão exige MFA, mas nenhum fator TOTP verificado foi encontrado',
      );
    }

    return { required: true, factorId: verifiedFactor.id };
  }

  /**
   * Desafia o fator e só resolve quando a sessão foi de fato elevada a AAL2.
   * Código inválido/expirado e indisponibilidade sobem como erro; nenhum
   * caminho retorna sucesso sem a elevação confirmada pela autoridade.
   */
  async verifyMFAChallenge(factorId: string, code: string): Promise<void> {
    const normalizedCode = code.replace(/\D/g, '');
    if (!/^\d{6}$/.test(normalizedCode)) {
      throw new Error('Informe o código de 6 dígitos do aplicativo autenticador');
    }

    const { data, error } = await supabase.auth.mfa.challenge({ factorId });
    if (error || !data?.id) {
      logger.error(
        'MFAService.verifyMFAChallenge - challenge',
        error ?? new Error('Missing challenge id'),
      );
      throw error ?? new Error('Supabase Auth returned no MFA challenge');
    }

    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: data.id,
      code: normalizedCode,
    });
    if (verifyError) {
      logger.error('MFAService.verifyMFAChallenge - verify', verifyError);
      throw verifyError;
    }

    const { data: assurance, error: assuranceError } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assuranceError || assurance?.currentLevel !== 'aal2') {
      logger.error(
        'MFAService.verifyMFAChallenge - assurance',
        assuranceError ?? new Error('Session was not elevated to AAL2'),
      );
      throw (
        assuranceError ??
        new Error('A sessão não foi elevada após a verificação do código')
      );
    }
  }

  /**
   * A indisponibilidade da lista não equivale a uma lista vazia. Consumidores
   * de ações destrutivas precisam diferenciar "nenhum fator" de "não consegui
   * consultar".
   */
  async listMFAFactors() {
    const { data, error } = await supabase.auth.mfa.listFactors();

    if (error) {
      logger.error('MFAService.listMFAFactors', error);
      throw error;
    }
    if (!data) {
      throw new Error('Supabase Auth returned no MFA factors payload');
    }

    return data.totp || [];
  }
}

export const mfaService = new MFAService();
