/**
 * SPONSORED AD CARD - NÍVEL AAA
 *
 * CARACTERÍSTICAS:
 * - Design otimizado para conversão de cliques
 * - Hierarquia visual clara (título e CTA em destaque)
 * - Badge "Patrocinado" discreto mas visível
 * - Tracking de cliques integrado
 * - Múltiplas variantes (banner, card, compact)
 * - Estados visuais ricos
 * - Animações Framer Motion
 * - Acessibilidade WCAG AAA
 * - TypeScript strict
 * - Memoização completa
 * - Responsividade completa
 * - SSOT compliant (usa tipo AdCampaignWithTargets)
 *
 * @author Kiro AI
 * @date 2026-04-15
 */

import { memo, forwardRef, useCallback, useMemo, useState } from 'react';
import { ExternalLink, Megaphone, Star, Store, type LucideIcon } from 'lucide-react';
import { motion } from 'framer-motion';
import { MOTION_DURATION_S } from '@/shared/constants/motion';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { cn } from '@/shared/utils/cn';
import {
  openSafeUrlInNewTab,
  resolveSafeRedirectUrl,
} from '@/shared/utils/safeRedirect';
import type { AdCampaignWithTargets } from '../types';

// ============================================================================
// CONSTANTS
// ============================================================================

const CARD_ANIMATION = {
  initial: { opacity: 0, y: 12, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, scale: 0.95 },
  transition: { duration: MOTION_DURATION_S.slow },
};

const HOVER_SCALE = 1.02;
const TAP_SCALE = 0.98;

// ============================================================================
// TYPES
// ============================================================================

interface SponsoredAdCardProps {
  campaign: AdCampaignWithTargets;
  variant?: 'banner' | 'card' | 'compact';
  index?: number;
  onAdClick?: (campaignId: string, ctaUrl: string | undefined) => void;
  className?: string;
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * URL de imagem exibivel, ou null sem imagem. Espacos nao sao imagem:
 * renderizar `<img src="   ">` so produz icone quebrado e alt duplicado.
 */
function resolveImageUrl(campaign: AdCampaignWithTargets): string | null {
  const imageUrl = campaign.image_url?.trim();
  return imageUrl ? imageUrl : null;
}

/**
 * Destino clicavel do CTA, ou null quando nao ha CTA exibivel.
 *
 * A solicitacao de campanha aceita caminho interno ou URL http(s) externa
 * (anunciante pode mandar para o proprio site/WhatsApp); o card precisa
 * honrar os dois. Sem `allowAnyHttpOrigin`, o safeRedirect bloqueava toda
 * origem externa e o CTA aprovado era um clique morto silencioso. A forma
 * explicita (interno ou http(s)://) espelha a validacao da solicitacao:
 * dominio pelado viraria caminho interno inventado, e credencial embutida
 * nunca e destino de anuncio. CTA invalido nao e exibido nem rastreado.
 */
function resolveCtaUrl(campaign: AdCampaignWithTargets): string | null {
  const rawUrl = campaign.cta_url?.trim();
  if (!campaign.cta_label?.trim() || !rawUrl) return null;

  const isInternalPath = rawUrl.startsWith('/') && !rawUrl.startsWith('//');
  const isHttpUrl = /^https?:\/\//i.test(rawUrl);
  if (!isInternalPath && !isHttpUrl) return null;

  if (isHttpUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.username || parsed.password) return null;
    } catch {
      return null;
    }
  }

  return resolveSafeRedirectUrl(rawUrl, {
    allowRelative: true,
    allowAnyHttpOrigin: true,
    context: 'sponsored-ad-cta',
  });
}

/**
 * Cópia provada da campanha: título em branco não ocupa o espaço
 * patrocinado nem vira nome acessível vazio — cai para o anunciante
 * gravado; sem nenhum dos dois, o card não é entregue. Descrição em
 * branco é ausência declarada pela omissão, nunca parágrafo vazio.
 */
function resolveCampaignCopy(campaign: AdCampaignWithTargets): {
  title: string | null;
  description: string | null;
} {
  const title =
    campaign.title?.trim() || campaign.advertiser_name?.trim() || null;
  const description = campaign.description?.trim() || null;
  return { title, description };
}

/**
 * Obtém ícone baseado no tipo de owner
 */
function getCampaignIcon(campaign: AdCampaignWithTargets): LucideIcon {
  if (campaign.owner_business_id) return Store;
  if (campaign.source === 'platform') return Star;
  return Megaphone;
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export const SponsoredAdCard = memo(
  forwardRef<HTMLDivElement, SponsoredAdCardProps>(function SponsoredAdCard(
    {
      campaign,
      variant = 'card',
      index = 0,
      onAdClick,
      className,
    },
    ref,
  ) {
    // ========================================================================
    // COMPUTED VALUES
    // ========================================================================

    const { title, description } = useMemo(
      () => resolveCampaignCopy(campaign),
      [campaign],
    );
    const imageUrl = useMemo(() => resolveImageUrl(campaign), [campaign]);
    // A falha e da URL, nao do card: o mesmo componente pode passar a
    // exibir a campanha de outra empresa, cuja imagem nao pode herdar
    // o erro da anterior. URL que falhou sai da tela (sem icone quebrado
    // nem area vazia); titulo, descricao e CTA seguem entregues.
    const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
    const hasImg = imageUrl !== null && failedImageUrl !== imageUrl;
    const ctaUrl = useMemo(() => resolveCtaUrl(campaign), [campaign]);
    const hasCta = ctaUrl !== null;
    const CampaignIcon = useMemo(() => getCampaignIcon(campaign), [campaign]);

    // ========================================================================
    // HANDLERS
    // ========================================================================

    const handleClick = useCallback(() => {
      if (!ctaUrl) return;

      // So rastreia clique que de fato abriu o destino (nunca sucesso falso).
      const opened = openSafeUrlInNewTab(ctaUrl, {
        allowRelative: true,
        allowAnyHttpOrigin: true,
        context: 'sponsored-ad-cta',
      });
      if (opened) {
        onAdClick?.(campaign.id, ctaUrl);
      }
    }, [campaign.id, ctaUrl, onAdClick]);

    if (!title) return null;

    // ========================================================================
    // RENDER VARIANTS
    // ========================================================================

    if (variant === 'compact') {
      return (
        <motion.article
          ref={ref}
          {...CARD_ANIMATION}
          transition={{ ...CARD_ANIMATION.transition, delay: Math.min(index, 5) * 0.05 }}
          whileHover={{ scale: HOVER_SCALE }}
          whileTap={{ scale: TAP_SCALE }}
          onClick={handleClick}
          className={cn(
            'group relative flex items-center gap-2 overflow-hidden rounded-lg border border-primary/20 bg-primary/5 p-2 transition-all duration-200 hover:border-primary/40 hover:shadow-md',
            hasCta && 'cursor-pointer',
            className,
          )}
          role="article"
          aria-label={`Anúncio patrocinado: ${title}`}
        >
          {/* Ícone */}
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-primary/20 to-purple-500/20">
            <CampaignIcon className="h-5 w-5 text-primary" />
          </div>

          {/* Conteúdo */}
          <div className="min-w-0 flex-1">
            <p className="line-clamp-1 text-xs font-bold leading-tight text-foreground transition-colors group-hover:text-primary">
              {title}
            </p>
            <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <Megaphone className="h-2.5 w-2.5" />
              Patrocinado
            </div>
          </div>

          {/* Arrow */}
          {hasCta && (
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" />
          )}
        </motion.article>
      );
    }

    if (variant === 'banner') {
      return (
        <motion.article
          ref={ref}
          {...CARD_ANIMATION}
          transition={{ ...CARD_ANIMATION.transition, delay: Math.min(index, 3) * 0.1 }}
          whileHover={{ scale: 1.005 }}
          whileTap={{ scale: 0.995 }}
          onClick={handleClick}
          className={cn(
            'group relative flex items-center gap-4 overflow-hidden rounded-xl border border-primary/20 bg-gradient-to-r from-primary/5 to-purple-500/5 p-4 transition-all duration-300 hover:border-primary/40 hover:shadow-lg',
            hasCta && 'cursor-pointer',
            className,
          )}
          role="article"
          aria-label={`Anúncio patrocinado: ${title}`}
        >
          {/* Badge Patrocinado */}
          <div className="absolute right-3 top-3">
            <Badge className="bg-primary/10 text-primary border-primary/20 text-[10px] font-bold">
              <Megaphone className="mr-0.5 h-2.5 w-2.5" />
              Patrocinado
            </Badge>
          </div>

          {/* Imagem (opcional) */}
          {hasImg && (
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg">
              <img
                src={imageUrl!}
                alt={title ?? ""}
                className="h-full w-full object-cover"
                loading="lazy"
                onError={() => setFailedImageUrl(imageUrl)}
              />
            </div>
          )}

          {/* Conteúdo */}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h3 className="line-clamp-1 text-base font-bold text-foreground transition-colors group-hover:text-primary">
              {title}
            </h3>
            {description && (
              <p className="line-clamp-2 text-sm text-muted-foreground">
                {description}
              </p>
            )}
          </div>

          {/* CTA */}
          {hasCta && (
            <Button
              size="sm"
              className="shrink-0 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
              onClick={(e) => {
                e.stopPropagation();
                handleClick();
              }}
            >
              {campaign.cta_label}
              <ExternalLink className="ml-1 h-3.5 w-3.5" />
            </Button>
          )}

          {/* Hover Glow Effect */}
          <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100">
            <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-purple-500/5" />
          </div>
        </motion.article>
      );
    }

    // ========================================================================
    // CARD VARIANT (DEFAULT)
    // ========================================================================

    return (
      <motion.article
        ref={ref}
        {...CARD_ANIMATION}
        transition={{ ...CARD_ANIMATION.transition, delay: Math.min(index, 8) * 0.04 }}
        whileHover={{ scale: HOVER_SCALE }}
        whileTap={{ scale: TAP_SCALE }}
        onClick={handleClick}
        className={cn(
          'group relative flex flex-col overflow-hidden rounded-xl border border-primary/20 bg-primary/5 transition-all duration-300 hover:border-primary/40 hover:shadow-xl',
          hasCta && 'cursor-pointer',
          className,
        )}
        role="article"
        aria-label={`Anúncio patrocinado: ${title}`}
      >
        {/* Badge Patrocinado */}
        <div className="absolute right-2 top-2 z-10">
          <Badge className="bg-background/80 text-muted-foreground border-border/50 backdrop-blur-sm text-[10px] font-medium">
            <Megaphone className="mr-0.5 h-2.5 w-2.5" />
            Patrocinado
          </Badge>
        </div>

        {/* Imagem */}
        {hasImg && (
          <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-primary/10 to-purple-500/10">
            <img
              src={imageUrl!}
              alt={title ?? ""}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              loading="lazy"
              onError={() => setFailedImageUrl(imageUrl)}
            />
          </div>
        )}

        {/* Conteúdo */}
        <div className="flex flex-col gap-2 p-3">
          {/* Título */}
          <h3 className="line-clamp-2 text-sm font-bold leading-tight text-foreground transition-colors group-hover:text-primary">
            {title}
          </h3>

          {/* Descrição */}
          {description && (
            <p className="line-clamp-2 text-xs text-muted-foreground leading-relaxed">
              {description}
            </p>
          )}

          {/* CTA */}
          {hasCta && (
            <div className="mt-1 flex items-center gap-1 text-xs font-semibold text-primary transition-colors group-hover:text-primary/80">
              <span>{campaign.cta_label}</span>
              <ExternalLink className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
            </div>
          )}
        </div>

        {/* Hover Glow Effect */}
        <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100">
          <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-purple-500/5" />
        </div>
      </motion.article>
    );
  }),
);

SponsoredAdCard.displayName = 'SponsoredAdCard';
