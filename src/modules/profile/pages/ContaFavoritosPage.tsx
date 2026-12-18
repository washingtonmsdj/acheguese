/**
 * ContaFavoritosPage — empresas favoritas do usuário na conta (/conta/favoritos).
 *
 * Superfície real sobre o store canônico de favoritos de empresas
 * (user_favorite_businesses via FavoritesQueryService): a mesma leitura que
 * alimenta os corações dos cards de Empresas. Erro de leitura nunca vira
 * "nenhum favorito": erro mostra alerta com nova tentativa, vazio só aparece
 * depois de uma leitura bem-sucedida sem registros.
 */
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Heart, Loader2, RefreshCw, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  FavoritesQueryService,
  type FavoriteBusiness,
} from "@/core/business/services/gastronomy.favorites.queries";
import { BusinessUrlService } from "@/core/business/services/BusinessUrlService";
import { businessFavoriteKeys } from "@/core/favorites/businessFavoriteKeys";
import { useSessionContext } from "@/core/session";
import { AccountSettingsShell } from "@/modules/profile/components/AccountSettingsShell";
import { Button } from "@/shared/components/ui/button";
import { BusinessLogo } from "@/shared/components/ui/business-logo";
import { APP_MODULE_SLUGS, buildAppModulePath } from "@/shared/config/moduleSlugs";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

const FAVORITES_LIMIT = 100;

function favoriteUrl(favorite: FavoriteBusiness): string | null {
  if (!favorite.business_slug || !favorite.business_geographic_path) return null;
  return BusinessUrlService.getCanonicalUrl({
    id: favorite.business_id,
    slug: favorite.business_slug,
    geographic_path: favorite.business_geographic_path,
  });
}

export default function ContaFavoritosPage() {
  const { user } = useSessionContext();
  const queryClient = useQueryClient();
  const userId = user?.id ?? "";

  const favoritesQuery = useQuery({
    queryKey: [...businessFavoriteKeys.records(userId, { limit: FAVORITES_LIMIT }), "conta-details"] as const,
    queryFn: () => FavoritesQueryService.getCurrentUserFavorites({ limit: FAVORITES_LIMIT }),
    enabled: !!userId,
    retry: false,
    staleTime: 2 * 60 * 1000,
  });

  const removeFavorite = useMutation({
    mutationFn: (businessId: string) => FavoritesQueryService.setFavorite(businessId, false),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: businessFavoriteKeys.all });
      toast.success("Removido dos favoritos");
    },
    onError: (error) => {
      toast.error(getFriendlyErrorMessage(error, "Erro ao remover favorito. Tente novamente."));
    },
  });

  const favorites = favoritesQuery.data ?? [];

  return (
    <>
      <Helmet>
        <title>Meus favoritos | Achegue-se</title>
        <meta name="description" content="Empresas que você salvou nos favoritos." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <AccountSettingsShell
        title="Meus favoritos"
        description="Empresas que você salvou para acessar rapidamente."
      >
        {favoritesQuery.isLoading ? (
          <div className="flex items-center justify-center gap-3 py-12" role="status">
            <Loader2 className="h-6 w-6 animate-spin text-territory-brand" aria-hidden="true" />
            <p className="text-sm text-territory-muted">Carregando favoritos...</p>
          </div>
        ) : favoritesQuery.isError ? (
          <section
            role="alert"
            className="rounded-2xl border border-territory-border bg-territory-surface p-6 text-center sm:p-8"
          >
            <CircleAlert className="mx-auto h-10 w-10 text-territory-warm" aria-hidden="true" />
            <h2 className="mt-4 font-heading text-lg font-bold text-territory-ink">
              Não foi possível carregar seus favoritos
            </h2>
            <p className="mt-2 text-sm leading-5 text-territory-muted">
              Isso não significa que sua lista esteja vazia. Seus favoritos não foram alterados.
            </p>
            <Button
              type="button"
              className="mt-5 gap-2"
              onClick={() => void favoritesQuery.refetch()}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Tentar novamente
            </Button>
          </section>
        ) : favorites.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-territory-border bg-territory-surface p-8 text-center sm:p-12">
            <Heart className="mx-auto h-12 w-12 text-territory-muted/45" aria-hidden="true" />
            <h2 className="mt-4 font-heading font-bold text-territory-ink">Nenhum favorito ainda</h2>
            <p className="mt-2 text-sm text-territory-muted">
              Toque no coração de uma empresa para salvá-la aqui.
            </p>
            <Button asChild className="mt-4 bg-territory-sun text-territory-ink hover:bg-territory-sun/90">
              <Link to={buildAppModulePath(APP_MODULE_SLUGS.business)}>Explorar empresas</Link>
            </Button>
          </section>
        ) : (
          <>
            <p className="mb-4 text-sm text-territory-muted">
              {favorites.length}{" "}
              {favorites.length === 1 ? "empresa salva" : "empresas salvas"}
            </p>
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {favorites.map((favorite) => {
                const url = favoriteUrl(favorite);
                const name = favorite.business_name || "Empresa sem nome";
                return (
                  <li
                    key={favorite.favorite_id}
                    className="flex items-start gap-3 rounded-2xl border border-territory-border bg-territory-surface p-4"
                  >
                    <BusinessLogo
                      name={name}
                      logoUrl={favorite.business_logo_url}
                      alt={name}
                      className="h-12 w-12 shrink-0 rounded-xl"
                    />
                    <div className="min-w-0 flex-1">
                      {url ? (
                        <Link
                          to={url}
                          className="block truncate font-heading text-base font-bold text-territory-ink hover:text-territory-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-brand"
                        >
                          {name}
                        </Link>
                      ) : (
                        <span className="block truncate font-heading text-base font-bold text-territory-ink">
                          {name}
                        </span>
                      )}
                      {favorite.business_description ? (
                        <p className="mt-0.5 line-clamp-2 text-sm leading-5 text-territory-muted">
                          {favorite.business_description}
                        </p>
                      ) : null}
                      {favorite.business_rating > 0 ? (
                        <p className="mt-1 flex items-center gap-1 text-xs text-territory-muted">
                          <Star className="h-3.5 w-3.5 fill-current text-territory-sun" aria-hidden="true" />
                          {favorite.business_rating.toFixed(1)}
                          {favorite.business_total_reviews > 0
                            ? ` (${favorite.business_total_reviews})`
                            : ""}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      aria-label={`Remover ${name} dos favoritos`}
                      disabled={removeFavorite.isPending}
                      onClick={() => removeFavorite.mutate(favorite.business_id)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-territory-muted transition-colors hover:bg-territory-raised hover:text-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-brand disabled:opacity-50"
                    >
                      <Trash2 className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </AccountSettingsShell>
    </>
  );
}
