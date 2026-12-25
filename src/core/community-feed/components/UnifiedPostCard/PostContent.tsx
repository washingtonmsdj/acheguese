import React, { memo } from "react";
import { MapPin, Clock3 } from "lucide-react";
import { COMMUNITY_POST_CARD_COPY } from "@/core/community-feed/utils/communityCopy";
import {
  CIVIC_PROBLEM_TYPES,
  type CivicProblemType,
} from "@/shared/constants/civicProblemTypes";
import {
  STATUS_CONFIG,
  URGENCY_CONFIG,
  type PostStatus,
  type PostUrgency,
} from "@/shared/constants/statusConfig";
import { type PostType } from "@/shared/constants/postTypeConfig";
import {
  extractOpportunityPayload,
  getOpportunityTypeLabel,
  getOpportunityUrgencyLabel,
} from "@/core/work-opportunities";
import {
  getPublicPostPreview,
  stripTechnicalSeedMarker,
} from "@/core/posts/utils/publicPostContent";
import { UserText } from "@/shared/components/UserText";
import { ImageGallery } from "../ImageGallery";
import { resolveMediaAssetSource } from "@/core/media";

const civicTypeConfigMap = new Map(
  Object.entries(CIVIC_PROBLEM_TYPES) as Array<
    [CivicProblemType, (typeof CIVIC_PROBLEM_TYPES)[CivicProblemType]]
  >,
);
const statusConfigMap = new Map(
  Object.entries(STATUS_CONFIG) as Array<
    [PostStatus, (typeof STATUS_CONFIG)[PostStatus]]
  >,
);
const urgencyConfigMap = new Map(
  Object.entries(URGENCY_CONFIG) as Array<
    [PostUrgency, (typeof URGENCY_CONFIG)[PostUrgency]]
  >,
);

interface PostContentProps {
  postType?: PostType;
  content: string;
  image?: string;
  images?: string[];
  civicType?: CivicProblemType;
  status?: PostStatus;
  urgency?: PostUrgency;
  contentIntent?: string;
  displayFormat?: string;
  contentPayload?: Record<string, unknown>;
  tags?: string[];
  onTagClick?: (tag: string) => void;
}

export const PostContent = memo<PostContentProps>(
  ({
    postType,
    content,
    image,
    images,
    civicType,
    status,
    urgency,
    contentIntent,
    displayFormat,
    contentPayload,
    tags,
    onTagClick,
  }) => {
    const displayContent = stripTechnicalSeedMarker(content);
    const resolvedImage = resolveMediaAssetSource(image, "post_image");
    const civicTypeConfig = civicType
      ? civicTypeConfigMap.get(civicType)
      : undefined;
    const ProblemIcon = civicTypeConfig?.icon;
    const statusConfig = status ? statusConfigMap.get(status) : undefined;
    const urgencyConfig = urgency ? urgencyConfigMap.get(urgency) : undefined;
    const opportunityPayload =
      displayFormat === "opportunity_card" || contentIntent === "oportunidade"
        ? extractOpportunityPayload(contentPayload)
        : null;

    return (
      <>
        {opportunityPayload && (
          <div className="mb-3 rounded-xl bg-muted p-4">
            <p className="text-sm font-semibold text-muted-foreground">
              {COMMUNITY_POST_CARD_COPY.territoryOpportunityLabel}
            </p>
            <p className="mt-1 text-base font-semibold text-foreground">
              {opportunityPayload.headline ?? displayContent}
            </p>
            <div className="mt-2 space-y-1.5 text-sm text-foreground">
              <p className="flex items-center gap-2">
                <MapPin
                  className="h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                {opportunityPayload.territory_name ||
                  COMMUNITY_POST_CARD_COPY.localTerritoryFallback}
              </p>
              <p className="flex items-center gap-2">
                <Clock3
                  className="h-4 w-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                {getOpportunityTypeLabel(opportunityPayload.type)}, urgência{" "}
                {getOpportunityUrgencyLabel(
                  opportunityPayload.urgency,
                ).toLowerCase()}
              </p>
              {opportunityPayload.availability_notes && (
                <p className="text-muted-foreground">
                  {COMMUNITY_POST_CARD_COPY.availabilityPrefix}{" "}
                  {opportunityPayload.availability_notes}
                </p>
              )}
            </div>
          </div>
        )}

        <UserText
          text={displayContent}
          className="text-base leading-6 text-foreground"
        />

        {(postType as string) === "civic_report" &&
          (civicTypeConfig || statusConfig || urgencyConfig) && (
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {ProblemIcon && civicTypeConfig ? (
                <span className="inline-flex items-center gap-1.5 text-foreground">
                  <ProblemIcon className="h-4 w-4" aria-hidden="true" />
                  {civicTypeConfig.label}
                </span>
              ) : null}
              {/* A cor é só o ponto: o texto fica na cor de leitura do tema. */}
              {statusConfig ? (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: statusConfig.color }}
                  />
                  {statusConfig.label}
                </span>
              ) : null}
              {urgencyConfig ? (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: urgencyConfig.color }}
                  />
                  {COMMUNITY_POST_CARD_COPY.urgencyPrefix} {urgencyConfig.label}
                </span>
              ) : null}
            </p>
          )}

        {images && images.length > 0 ? (
          <div className="mt-2.5">
            <ImageGallery images={images} />
          </div>
        ) : resolvedImage ? (
          <div className="-mx-4 mt-2.5 overflow-hidden bg-muted sm:mx-0 sm:rounded-2xl">
            <img
              src={resolvedImage}
              alt={`Imagem anexada ao post: ${getPublicPostPreview(displayContent, 100, "")}`}
              className="aspect-[6/5] w-full object-cover sm:aspect-[4/3]"
              loading="lazy"
              decoding="async"
              width={1280}
              height={1280}
            />
          </div>
        ) : null}

        {tags && tags.length > 0 && (
          <div
            className="-mb-2 mt-1 flex flex-wrap gap-x-4"
            role="list"
            aria-label="Tags do post"
          >
            {tags.map((tag, index) => (
              <button
                key={index}
                onClick={(e) => {
                  e.stopPropagation();
                  onTagClick?.(tag);
                }}
                className="min-h-11 text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`${COMMUNITY_POST_CARD_COPY.postTagFilterAriaPrefix} ${tag}`}
                role="listitem"
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </>
    );
  },
);

PostContent.displayName = "PostContent";
