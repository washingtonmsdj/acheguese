import { supabase } from '@/integrations/supabase';
import { logger } from '@/shared/utils/logger';
import { isValidUUID } from '@/shared/utils/validation';

function assertRecommendationIds(businessId: string, userId: string): void {
  if (!isValidUUID(businessId) || !isValidUUID(userId)) {
    throw new Error('IDs invalidos para recomendacao');
  }
}

/**
 * O RPC devolve o estado provado como booleano. Qualquer outra coisa
 * (null, texto, objeto) e contrato quebrado: nunca coagir para false,
 * que a tela leria como "nao recomendado"/"recomendacao removida".
 */
function assertProvenRecommendationState(data: unknown): boolean {
  if (typeof data !== 'boolean') {
    throw new Error('Estado de recomendacao nao confirmado pelo servidor');
  }
  return data;
}

export class BusinessRecommendationService {
  static async isRecommendedByUser(
    businessId: string,
    userId: string,
  ): Promise<boolean> {
<<<<<<< ours
    // Erro de leitura nao e "nao recomendado": propagar para o chamador nao
    // cachear false nem inverter a recomendacao num toggle as cegas.
    if (!isValidUUID(businessId) || !isValidUUID(userId)) {
      throw new Error('IDs invalidos para recomendacao');
    }
=======
    assertRecommendationIds(businessId, userId);
>>>>>>> theirs

    const { data, error } = await supabase.rpc('is_business_recommended', {
      p_business_id: businessId,
      p_user_id: userId,
    });
<<<<<<< ours

    if (error) {
      logger.error('[BusinessRecommendationService] Failed to check recommendation', error, {
        businessId,
        userId,
      });
      throw error;
    }

<<<<<<< ours
      if (error) {
        logger.error('[BusinessRecommendationService] Failed to check recommendation', error, {
          businessId,
          userId,
        });
        // Erro != "nao recomendado": achatar em false faz o clique no
        // toggle inverter o estado real (remove recomendacao existente).
        throw error;
      }

      return data === true;
    } catch (error) {
      logger.error('[BusinessRecommendationService] Error in isRecommendedByUser', error);
      throw error;
=======
    if (typeof data !== 'boolean') {
      throw new Error('Resposta invalida ao verificar recomendacao');
>>>>>>> theirs
    }

    return data;
=======

    if (error) {
      logger.error('[BusinessRecommendationService] Failed to check recommendation', error, {
        businessId,
        userId,
      });
      // Erro de leitura nao e "nao recomendado": propagar para a tela
      // tratar como desconhecido e nunca alternar as cegas (o guard
      // de leitura da onda 286A era inerte com o false engolido aqui).
      throw error;
    }

    return assertProvenRecommendationState(data);
>>>>>>> theirs
  }

  static async toggleRecommendation(
    businessId: string,
    userId: string,
  ): Promise<boolean> {
    assertRecommendationIds(businessId, userId);

    const { data, error } = await supabase.rpc('toggle_business_recommendation', {
      p_business_id: businessId,
      p_user_id: userId,
    });

    if (error) {
      logger.error('[BusinessRecommendationService] Failed to toggle recommendation', error, {
        businessId,
        userId,
      });
      throw error;
    }

<<<<<<< ours
    if (typeof data !== 'boolean') {
      throw new Error('Resposta invalida ao atualizar recomendacao');
    }

    return data;
=======
    return assertProvenRecommendationState(data);
>>>>>>> theirs
  }
}
