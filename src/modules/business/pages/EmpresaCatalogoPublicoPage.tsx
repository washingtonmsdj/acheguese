import React from "react";

import { useMemo, useRef, useState, useCallback, useEffect } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Copy,
  Package,
  Search,
  Loader2,
  Star,
  Sparkles,
} from "lucide-react";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { Input } from "@/shared/components/ui/input";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { cn } from "@/shared/utils/cn";
import {
  useInfiniteScroll,
  usePaginatedState,
} from "@/shared/hooks/useInfiniteScroll";

import CatalogHeader from "@/shared/components/catalogo/CatalogHeader";
import CatalogBusinessCard from "@/shared/components/catalogo/CatalogBusinessCard";
import CatalogProductCard from "@/shared/components/catalogo/CatalogProductCard";
import { useBusinessNavigation } from "@/core/business/hooks/useBusinessNavigation";
import { useBusinessUrls } from "@/core/business/hooks/useBusinessUrls";
import { ALERT_STATUS } from "@/shared/types/constants";
import { BusinessNotFoundError, BusinessService } from "@/core/business";
import { businessCatalogQueryKeys } from "@/core/business/services/businessCatalogQueryKeys";
import { resolveMediaAssetSource } from "@/shared/media/mediaAssetReference";
import { logger } from "@/shared/utils/logger";
import { matchesCatalogProductSearch } from "./catalogProductSearch";
type Biz = {
  id: string;
  name: string;
  category: string;
  logo: string | null;
  capa: string | null;
  neighborhood: string | null;
  description: string | null;
  slug?: string;
  nicho?: string;
  city?: string;
  is_premium?: boolean;
};

type Product = {
  id: string;
  name: string;
  description: string | null;
  price: number | null;
  image_url: string | null;
  category: string | null;
  active: boolean;
  featured: boolean;
  promotion: boolean;
  destaque: boolean;
  promocao: boolean;
  promotional_price: number | null;
};

const PAGE_SIZE = 20;

// Categoria é texto livre no gestor: "Bebidas", "bebidas" e "BEBIDAS"
// (ou "Açaí"/"acai") são a mesma categoria para o visitante. A chave
// dobrada (caixa, acento e espaços) é a identidade; o rótulo exibido é
// a primeira variante encontrada. Sem isso cada variante virava um
// chip e cada chip mostrava só parte dos itens da categoria.
function foldCategoryKey(category: string) {
  return category
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

function EmpresaCatalogoPublicoPageInner({ id }: { id?: string }) {
  const navigate = useNavigate();
  const { navigateToBusiness } = useBusinessNavigation();
  const businessUrls = useBusinessUrls();
  const [searchParams, setSearchParams] = useSearchParams();

  const categoryParam = (searchParams.get("category") || "todas").trim();
  const [search, setSearch] = useState("");
  // Erro de leitura ≠ catálogo vazio: sem este estado, uma falha de rede
  // caía no "Nenhum item encontrado" (vazio falso) e o sentinel de scroll
  // seguia pedindo páginas seguintes em loop.
  const [productsError, setProductsError] = useState(false);

  const {
    data: biz,
    isLoading: bizLoading,
    isError: bizError,
    refetch: refetchBiz,
  } = useQuery({
    queryKey: businessCatalogQueryKeys.publicBusiness(id ?? ""),
    queryFn: async () => {
      if (!id) return null;
      let data;
      try {
        data = await BusinessService.getBusinessById(id);
      } catch (error) {
        // Inexistente é indisponível provado; qualquer outra falha de
        // leitura (rede/servidor) sobe como erro — nunca vira
        // "Catálogo indisponível" para uma empresa que pode existir.
        if (error instanceof BusinessNotFoundError) return null;
        throw error;
      }
      if (!data || (data.status && data.status !== ALERT_STATUS.ACTIVE)) return null;

      return {
        id: data.id,
        name: data.name,
        category: data.category,
        logo: resolveMediaAssetSource(data.logo_url),
        capa: resolveMediaAssetSource(data.banner_url),
        neighborhood: data.location?.name || null,
        description: data.description || null,
        slug: data.slug,
        nicho: data.category,
        city: data.location?.name || data.geographic_path?.split('/').at(-1),
        is_premium: data.is_premium,
      } as Biz;
    },
    enabled: !!id,
  });

  // Paginated products
  const {
    items: products,
    page,
    hasMore,
    loading,
    initialLoading,
    setLoading,
    setInitialLoading,
    appendItems,
    nextPage,
    reset,
  } = usePaginatedState<Product>();

  const fetchPage = useCallback(
    async (pageNum: number) => {
      setLoading(true);
      try {
        if (!id) {
          appendItems([], pageNum === 0);
          return;
        }

        const data = await BusinessService.getProductsPage(id, pageNum, PAGE_SIZE);
        const mappedProducts: Product[] = data.map((product) => ({
          id: product.id,
          name: product.name,
          description: product.description || null,
          // ?? e não ||: preço 0 é "Gratuito" (promessa do gestor), não
          // ausência de preço — || apagava o zero e o item gratuito
          // aparecia sem preço/"Consultar preço" para o visitante.
          price: product.price ?? null,
          image_url: product.image_url || null,
          category: product.category?.trim() || null,
          active: product.active,
          featured: product.featured,
          promotion: product.promotion,
          destaque: product.featured,
          promocao: product.promotion,
          promotional_price:
            typeof product.promotional_price === "number"
              ? product.promotional_price
              : null,
        }));

        appendItems(mappedProducts, pageNum === 0);
        setProductsError(false);
      } catch {
        setProductsError(true);
      } finally {
        setLoading(false);
        setInitialLoading(false);
      }
    },
    [id, setLoading, setInitialLoading, appendItems],
  );

  useEffect(() => {
    if (id) fetchPage(0);
  }, [fetchPage, id]);
  useEffect(() => {
    if (page > 0) fetchPage(page);
  }, [fetchPage, page]);

  // O sentinel só monta depois que a empresa resolve; se os produtos já
  // assentaram, o observer do hook pode nunca ligar e o resto do catálogo
  // fica inalcançável. O botão explícito abaixo é a via garantida — e a
  // trava compartilhada impede botão + sentinel de pularem uma página.
  // Com erro pendente, nada avança página sozinho: só o retry explícito
  // refaz a mesma página que falhou.
  const loadMoreLockRef = useRef(false);
  useEffect(() => {
    if (!loading) loadMoreLockRef.current = false;
  }, [loading]);
  const onLoadMore = useCallback(() => {
    if (loadMoreLockRef.current || loading || !hasMore || productsError) return;
    loadMoreLockRef.current = true;
    nextPage();
  }, [hasMore, loading, nextPage, productsError]);
  const { sentinelRef } = useInfiniteScroll({
    hasMore: hasMore && !productsError,
    loading,
    onLoadMore,
  });
  const retryProducts = useCallback(() => {
    void fetchPage(products.length === 0 ? 0 : page);
  }, [fetchPage, page, products.length]);

  // Categories from loaded products, uma por chave dobrada: variantes
  // de caixa/acento/espaço da mesma categoria não duplicam o chip.
  // "todas" é o sentinela do filtro e nunca vira chip de categoria.
  const categories = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const p of products) {
      const label = (p.category || "").trim().replace(/\s+/g, " ");
      const key = foldCategoryKey(label);
      if (key && key !== "todas" && !byKey.has(key)) byKey.set(key, label);
    }
    return [
      "todas",
      ...Array.from(byKey.values()).sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
    ];
  }, [products]);

  // A URL pode trazer a categoria em outra caixa/acento: resolve para
  // o rótulo do chip em vez de cair calado em "Todas".
  const selectedCategory =
    categories.find(
      (cat) => foldCategoryKey(cat) === foldCategoryKey(categoryParam),
    ) ?? "todas";

  const filteredProducts = useMemo(() => {
    return products
      .filter(
        (p) =>
          selectedCategory === "todas" ||
          foldCategoryKey(p.category || "") ===
            foldCategoryKey(selectedCategory),
      )
      .filter((p) => matchesCatalogProductSearch(p, search));
  }, [products, search, selectedCategory]);

  const setCategory = (cat: string) => {
    const next = new URLSearchParams(searchParams);
    if (cat === "todas") next.delete("category");
    else next.set("category", cat);
    setSearchParams(next, { replace: true });
  };

  const share = async () => {
    const url = window.location.href;
    if ('share' in navigator && typeof (navigator as Navigator & { share?: (data: ShareData) => Promise<void> }).share === 'function') {
      try {
        await (navigator as Navigator & { share: (data: ShareData) => Promise<void> }).share({ title: biz?.name || "Catálogo", url });
        return;
      } catch (err) {
        // Cancelar o share nativo é escolha do usuário, não falha:
        // sem fallback para clipboard e sem toast de sucesso/erro.
        if ((err as { name?: unknown } | null)?.name === "AbortError") return;
        logger.error("Share failed", err as Error, {
          page: "EmpresaCatalogoPublicoPage",
          action: "share",
          businessId: biz?.id,
        });
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copiado!");
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  };

  if (bizLoading) {
    return (
      <div className="min-h-screen bg-background">
        <div className="sticky top-0 z-20 px-4 py-3 border-b bg-card/80 backdrop-blur">
          <Skeleton className="h-6 w-32 mx-auto" />
        </div>
        <div className="px-4 py-4 space-y-4">
          <Skeleton className="h-40 rounded-2xl" />
          <Skeleton className="h-9" />
          <div className="flex gap-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-8 w-24 rounded-full" />
            ))}
          </div>
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-24 rounded-2xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (bizError) {
    return (
      <div className="min-h-screen bg-background">
        <CatalogHeader
          onBack={() => navigate(businessUrls.list)}
          title="Catálogo"
        />
        <div className="px-4 py-10 text-center" role="alert">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-secondary flex items-center justify-center">
            <Package className="h-6 w-6 text-muted-foreground" />
          </div>
          <h1 className="mt-4 text-lg font-bold font-display">
            Não foi possível carregar o catálogo
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Verifique sua conexão e tente novamente.
          </p>
          <Button className="mt-5" onClick={() => void refetchBiz()}>
            Tentar novamente
          </Button>
        </div>
      </div>
    );
  }

  if (!biz) {
    return (
      <div className="min-h-screen bg-background">
        <CatalogHeader
          onBack={() => navigate(businessUrls.list)}
          title="Catálogo"
        />
        <div className="px-4 py-10 text-center">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-secondary flex items-center justify-center">
            <Package className="h-6 w-6 text-muted-foreground" />
          </div>
          <h1 className="mt-4 text-lg font-bold font-display">
            Catálogo indisponível
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Essa empresa não está disponível para visualização pública.
          </p>
          <Button className="mt-5" onClick={() => navigate(businessUrls.list)}>
            Ver empresas
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <CatalogHeader
        onBack={() =>
          navigateToBusiness({
            id: biz.id,
            slug: biz.slug,
            is_premium: biz.is_premium,
          })
        }
        title="Catálogo"
        onShare={share}
      />
      
      <div className="px-4 py-4">
        <CatalogBusinessCard biz={biz} />

        <div className="mt-4 relative">
          <Search aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Buscar no catálogo"
            enterKeyHint="search"
            autoComplete="off"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar no catálogo..."
            className="pl-9 h-9"
          />
        </div>

        <div
          role="group"
          aria-label="Filtrar por categoria"
          className="mt-3 flex gap-2 overflow-x-auto scrollbar-hide pb-1"
        >
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={selectedCategory === cat}
              onClick={() => setCategory(cat)}
              className={cn(
                "px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border transition-all",
                selectedCategory === cat
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-secondary text-secondary-foreground border-border",
              )}
            >
              {cat === "todas" ? "Todas" : cat}
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-3">
          {initialLoading ? (
            <>
              <p role="status" aria-label="Carregando itens do catálogo" className="sr-only">
                Carregando itens do catálogo
              </p>
              <div aria-hidden="true" className="space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-24 rounded-2xl" />
                ))}
              </div>
            </>
          ) : filteredProducts.length === 0 &&
            productsError &&
            products.length === 0 ? (
            <div className="text-center py-12" role="alert">
              <p className="text-sm text-muted-foreground">
                Não foi possível carregar o catálogo. Verifique sua conexão
                e tente novamente.
              </p>
              <Button className="mt-4" onClick={retryProducts}>
                Tentar novamente
              </Button>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div
              role="status"
              className="text-center py-12 text-muted-foreground text-sm"
            >
              Nenhum item encontrado
              {selectedCategory !== "todas" ? ` em "${selectedCategory}"` : ""}.
            </div>
          ) : (
            filteredProducts.map((p) => (
              <CatalogProductCard key={p.id} product={p} />
            ))
          )}

          {loading && !initialLoading && (
            <div role="status" aria-label="Carregando mais itens" className="flex justify-center py-4">
              <Loader2
                aria-hidden="true"
                className="h-5 w-5 animate-spin text-muted-foreground"
              />
              <span className="sr-only">Carregando mais itens</span>
            </div>
          )}
          {productsError && products.length > 0 && (
            <div className="text-center py-4" role="alert">
              <p className="text-sm text-muted-foreground">
                Não foi possível carregar mais itens do catálogo.
              </p>
              <Button className="mt-3" onClick={retryProducts}>
                Tentar novamente
              </Button>
            </div>
          )}
          {hasMore && !initialLoading && !productsError && (
            <div className="flex justify-center py-2">
              <Button
                variant="outline"
                onClick={onLoadMore}
                disabled={loading}
              >
                Carregar mais itens
              </Button>
            </div>
          )}
          <div ref={sentinelRef} className="h-1" />
        </div>
      </div>
    </div>
  );
}

export default function EmpresaCatalogoPublicoPage() {
  const { id } = useParams();
  // Trocar de empresa na mesma rota remonta a página: busca, paginação e
  // produtos são estado local e nunca podem vazar da empresa anterior
  // (nem por resposta tardia da leitura dela).
  return <EmpresaCatalogoPublicoPageInner key={id ?? ""} id={id} />;
}
