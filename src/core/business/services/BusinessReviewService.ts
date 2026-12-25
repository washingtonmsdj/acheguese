import { invokeSupabaseBroker } from "@/core/infrastructure/edge-functions/edgeFunctionBroker";
import {
  assertValidReviewComment,
  assertValidReviewRating,
  sanitizeReviewComment,
} from "@/core/reviews/services/reviewRow";

export interface BusinessReviewCreateInput {
  reviewed_profile_id: string;
  reviewer_profile_id: string;
  rating: number;
  comment?: string;
  photos?: string[];
  order_id?: string;
}

export interface BusinessReviewUpdateInput {
  rating?: number;
  comment?: string;
  photos?: string[];
}

export interface BusinessReviewResponseInput {
  business_response: string;
}

type BusinessReviewAction =
  | "canUserReviewBusiness"
  | "createReview"
  | "updateReview"
  | "deleteReview"
  | "addBusinessResponse";

const FUNCTION_NAME = "business-reviews-rpc";
const SERVICE_NAME = "BusinessReviewService";

/**
 * O broker so garante que a resposta tem a propriedade `data`; o
 * conteudo pode vir nulo ou malformado. Sem conferir o ack, este
 * adaptador reportava sucesso falso (create sem id, update/resposta
 * de outra avaliacao) ou quebrava com TypeError cru. Ack invalido e
 * erro nomeado, nunca sucesso nem "nao pode avaliar".
 */
function ackRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object") {
    throw new Error("A avaliacao nao foi confirmada pelo servidor.");
  }
  return value as Record<string, unknown>;
}

function ackReviewId(value: unknown): string {
  const record = ackRecord(value);
  const review =
    record.review && typeof record.review === "object"
      ? (record.review as Record<string, unknown>)
      : null;
  const id =
    typeof record.id === "string" && record.id.trim()
      ? record.id
      : review && typeof review.id === "string" && review.id.trim()
        ? review.id
        : null;
  if (!id) {
    throw new Error("A avaliacao nao foi confirmada pelo servidor.");
  }
  return id;
}

function assertAckForReview(value: unknown, reviewId: string): void {
  if (ackReviewId(value) !== reviewId) {
    throw new Error("A avaliacao nao foi confirmada pelo servidor.");
  }
}

export class BusinessReviewService {
  private static invoke(
    action: BusinessReviewAction,
    params: Record<string, unknown> = {},
  ): Promise<unknown> {
    return invokeSupabaseBroker<unknown, BusinessReviewAction>({
      action,
      functionName: FUNCTION_NAME,
      noDataMessage: "Business reviews broker returned no data",
      params,
      serviceName: SERVICE_NAME,
    });
  }

  static async canUserReviewBusiness(
    businessProfileId: string,
    reviewerProfileId?: string | null,
  ): Promise<boolean> {
    const result = ackRecord(
      await this.invoke("canUserReviewBusiness", {
        businessProfileId,
        reviewerProfileId: reviewerProfileId ?? undefined,
      }),
    );
    if (typeof result.canReview !== "boolean") {
      throw new Error("A avaliacao nao foi confirmada pelo servidor.");
    }
    return result.canReview;
  }

  static async createReview(
    input: BusinessReviewCreateInput,
  ): Promise<{ id: string }> {
    assertValidReviewRating(input.rating);
    assertValidReviewComment(input.comment);
    const result = await this.invoke("createReview", {
      reviewedProfileId: input.reviewed_profile_id,
      reviewerProfileId: input.reviewer_profile_id,
      rating: input.rating,
      comment: sanitizeReviewComment(input.comment) ?? undefined,
      photos: input.photos,
      orderId: input.order_id,
    });
    return { id: ackReviewId(result) };
  }

  static async updateReview(
    reviewId: string,
    input: BusinessReviewUpdateInput,
  ): Promise<void> {
    if (input.rating !== undefined) assertValidReviewRating(input.rating);
    assertValidReviewComment(input.comment);
    const result = await this.invoke("updateReview", {
      reviewId,
      rating: input.rating,
      // Branco explicito segue como "" (limpar), nao vira "nao altera".
      comment:
        input.comment === undefined
          ? undefined
          : (sanitizeReviewComment(input.comment) ?? ""),
      photos: input.photos,
    });
    assertAckForReview(result, reviewId);
  }

  static async deleteReview(reviewId: string): Promise<void> {
    const result = ackRecord(await this.invoke("deleteReview", { reviewId }));
    if (result.deleted !== true) throw new Error("Review was not deleted");
  }

  static async addBusinessResponse(
    reviewId: string,
    input: BusinessReviewResponseInput,
  ): Promise<void> {
    const businessResponse =
      typeof input.business_response === "string"
        ? input.business_response.trim()
        : "";
    if (!businessResponse) {
      throw new Error("A resposta da empresa nao pode ficar vazia.");
    }
    const result = await this.invoke("addBusinessResponse", {
      reviewId,
      businessResponse,
    });
    assertAckForReview(result, reviewId);
  }
}
