import { supabase } from '@/integrations/supabase';
import { logger } from '@/shared/utils/logger';
import { isValidUUID } from '@/shared/utils/validation';

export class BusinessRecommendationService {
  static async isRecommendedByUser(
    businessId: string,
    userId: string,
  ): Promise<boolean> {
    try {
      if (!isValidUUID(businessId) || !isValidUUID(userId)) {
        return false;
      }

      const { data, error } = await supabase.rpc('is_business_recommended', {
        p_business_id: businessId,
        p_user_id: userId,
      });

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
    }
  }

  static async toggleRecommendation(
    businessId: string,
    userId: string,
  ): Promise<boolean> {
    if (!isValidUUID(businessId) || !isValidUUID(userId)) {
      throw new Error('IDs invalidos para recomendacao');
    }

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

    return data === true;
  }
}
