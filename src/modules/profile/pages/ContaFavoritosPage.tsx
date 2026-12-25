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
import { Heart, Star } from "lucide-react";
import { toast } from "sonner";

import { BusinessTile } from "@/core/business/components/BusinessTile";
import {
  FavoritesQueryService,
  type FavoriteBusiness,
} from "@/core/business/services/gastronomy.favorites.queries";
import { BusinessUrlService } from "@/core/business/services/BusinessUrlService";
import { businessFavoriteKeys } from "@/core/favorites/businessFavoriteKeys";
import { useSessionContext } from "@/core/session";
import { AccountSettingsShell } from "@/modules/profile/components/AccountSettingsShell";
import { Button } from "@/shared/components/ui/button";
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
        description="Empresas que você salvou."
      >
        {favoritesQuery.isLoading ? (
          <p className="py-6 text-territory-muted-strong" role="status">
            Carregando favoritos…
          </p>
        ) : favoritesQuery.isError ? (
          <div role="alert" className="py-6">
            <h2 className="mb-0 mt-0 text-lg font-semibold">
              Não foi possível carregar seus favoritos
            </h2>
            <p className="mb-0 mt-1 text-territory-muted-strong">
              Eles continuam salvos. Confira a internet e tente de novo.
            </p>
            <Button
              type="button"
              className="mt-4 min-h-12 rounded-full px-6"
              onClick={() => void favoritesQuery.refetch()}
            >
              Tentar novamente
            </Button>
          </div>
        ) : favorites.length === 0 ? (
          <div className="py-12 text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-accent text-territory-brand">
              <Heart className="h-6 w-6" aria-hidden="true" />
            </span>
            <h2 className="mb-0 mt-4 text-lg font-semibold">Nenhum favorito ainda</h2>
            <p className="mb-0 mt-1 text-territory-muted-strong">
              Toque no coração de uma empresa para guardar aqui.
            </p>
            <Button asChild className="mt-5 min-h-12 rounded-full px-6">
              <Link to={buildAppModulePath(APP_MODULE_SLUGS.business)}>Ver empresas</Link>
            </Button>
          </div>
        ) : (
          <>
            <p className="mb-0 text-territory-muted" role="status">
              {favorites.length} {favorites.length === 1 ? "empresa salva" : "empresas salvas"}
            </p>
            <ul className="m-0 list-none divide-y divide-territory-border p-0">
              {favorites.map((favorite) => {
                const url = favoriteUrl(favorite);
                const name = favorite.business_name || "Empresa sem nome";
                const hasRating =
                  favorite.business_rating > 0 && favorite.business_total_reviews > 0;
                const copy = (
                  <>
                    <BusinessTile category={null} logoUrl={favorite.business_logo_url} />
                    <span className="min-w-0 flex-1">
                      <strong className="block break-words font-medium">{name}</strong>
                      {favorite.business_description ? (
                        <span className="line-clamp-2 text-sm text-territory-muted">
                          {favorite.business_description}
                        </span>
                      ) : null}
                      {hasRating ? (
                        <span className="mt-0.5 flex items-center gap-1 text-sm font-medium">
                          <Star
                            className="h-4 w-4 fill-territory-star text-territory-star"
                            aria-hidden="true"
                          />
                          {favorite.business_rating.toFixed(1).replace(".", ",")}
                          <span className="font-normal text-territory-muted">
                            ({favorite.business_total_reviews})
                          </span>
                        </span>
                      ) : null}
                    </span>
                  </>
                );
                const rowClass = "flex min-h-[4.75rem] min-w-0 flex-1 items-center gap-3.5 py-3";
                return (
                  <li key={favorite.favorite_id} className="flex items-center gap-1">
                    {url ? (
                      <Link to={url} className={rowClass}>{copy}</Link>
                    ) : (
                      <div className={rowClass}>{copy}</div>
                    )}
                    <button
                      type="button"
                      aria-label={`Remover ${name} dos favoritos`}
                      disabled={removeFavorite.isPending}
                      onClick={() => removeFavorite.mutate(favorite.business_id)}
                      className="h-11 w-11 shrink-0 rounded-full text-territory-brand hover:bg-territory-raised disabled:opacity-60"
                    >
                      <Heart className="h-5 w-5 fill-current" aria-hidden="true" />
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
