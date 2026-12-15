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
        return false;
      }

      return data === true;
    } catch (error) {
      logger.error('[BusinessRecommendationService] Error in isRecommendedByUser', error);
      return false;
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
