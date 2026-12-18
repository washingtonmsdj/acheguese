/**
 * ClassifiedCanonicalRoute - Rota canônica de classificado
 *
 * Resolve classificado pela URL canônica completa:
 * /:uf/:cidade/:bairro/classificados/:categoria/:subcategoria/:slug/:publicId
 *
 * Comportamento:
 * - Resolve pelo public_id (âncora estável)
 * - Renderiza o detalhe diretamente, sem redirect de canonicalização
 * - 404 visível se não encontrado
 *
 * @version 1.0.0
 */
import { logger } from '@/shared/utils/logger';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { classifiedUrlService } from "@/core/classifieds/services";
import { PassivePageFallback } from '@/shared/components/loading/PassivePageFallback';
import { getActiveMessagingProviderIds } from '@/app/config/messagingProviderScope';

const ClassificadoDetailPage = lazy(() => import('@/modules/classifieds/pages/ClassificadoDetailPage'));

export default function ClassifiedCanonicalRoute() {
  const internalMessagingEnabled =
    getActiveMessagingProviderIds().includes("classifieds");
  const { uf, cidade, bairro, categoria, subcategoria, slug, publicId } = useParams<{
    uf: string;
    cidade: string;
    bairro: string;
    categoria: string;
    subcategoria: string;
    slug: string;
    publicId: string;
  }>();

  const [resolution, setResolution] = useState<{
    status: 'loading' | 'found' | 'not-found' | 'error';
    classifiedId?: string;
  }>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function resolve() {
      if (!uf || !cidade || !bairro || !categoria || !subcategoria || !slug || !publicId) {
        if (!cancelled) setResolution({ status: 'not-found' });
        return;
      }

      try {
        const result = await classifiedUrlService.resolveByCanonicalUrl(
          uf,
          cidade,
          bairro,
          categoria,
          subcategoria,
          slug,
          publicId
        );

        if (!result) {
          logger.warn('[ClassifiedCanonicalRoute] Classificado não encontrado:', publicId);
          if (!cancelled) setResolution({ status: 'not-found' });
          return;
        }

        if (!cancelled) {
          setResolution({
            status: 'found',
            classifiedId: result.id,
          });
        }
      } catch (error) {
        // Onda 289B: erro de leitura nao e 404 — estado proprio com retry.
        logger.error('[ClassifiedCanonicalRoute] Erro ao resolver:', error);
        if (!cancelled) setResolution({ status: 'error' });
      }
    }

    resolve();
    return () => {
      cancelled = true;
    };
  }, [uf, cidade, bairro, categoria, subcategoria, slug, publicId, attempt]);

  if (resolution.status === 'loading') {
    return <PassivePageFallback />;
  }

  if (resolution.status === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <div className="max-w-md text-center">
          <p className="text-lg font-semibold text-foreground">
            Não foi possível carregar este classificado
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Houve uma falha ao consultar o anúncio. Isso não significa que ele
            deixou de existir.
          </p>
          <button
            type="button"
            onClick={() => {
              setResolution({ status: 'loading' });
              setAttempt((value) => value + 1);
            }}
            className="mt-4 inline-block text-sm text-primary underline"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  if (resolution.status === 'not-found') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <div className="max-w-md text-center">
          <p className="text-4xl font-bold text-muted-foreground">404</p>
          <p className="mt-2 text-lg font-semibold text-foreground">Classificado não encontrado</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Este classificado não existe mais ou foi removido.
          </p>
          <a href="/classificados" className="mt-4 inline-block text-sm text-primary underline">
            Voltar para classificados
          </a>
        </div>
      </div>
    );
  }

  // Renderiza página de detalhe com ID resolvido
  return (
    <Suspense fallback={<PassivePageFallback />}>
      <ClassificadoDetailPage
        classifiedId={resolution.classifiedId}
        internalMessagingEnabled={internalMessagingEnabled}
      />
    </Suspense>
  );
}
