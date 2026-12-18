import React from "react";

import { useState, useCallback, useEffect, useRef } from "react";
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
import { useBusinessNavigation } from "@/modules/business/hooks/useBusinessNavigation";
import { useBusinessUrls } from "@/modules/business/hooks/useBusinessUrls";
import { ALERT_STATUS } from "@/shared/types/constants";
import { BusinessService } from "@/core/business";
<<<<<<< ours
import { BusinessNotFoundError } from "@/core/business/services/BusinessService";
=======
import { businessCatalogQueryKeys } from "@/core/business/services/businessCatalogQueryKeys";
>>>>>>> theirs
import { logger } from "@/shared/utils/logger";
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
  category: string;
  active: boolean;
  featured: boolean;
  promotion: boolean;
  destaque: boolean;
  promocao: boolean;
  promotional_price: number | null;
};

const PAGE_SIZE = 20;

export default function EmpresaCatalogoPublicoPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { navigateToBusiness } = useBusinessNavigation();
  const businessUrls = useBusinessUrls();
  const [searchParams, setSearchParams] = useSearchParams();

  const categoryParam = (searchParams.get("category") || "todas").trim();
  const [search, setSearch] = useState("");
  const [productsError, setProductsError] = useState(false);

<<<<<<< ours
  const { data: biz, isLoading: bizLoading, isError: bizError, refetch: refetchBiz } = useQuery({
    queryKey: ["business", "catalog", id],
=======
  const { data: biz, isLoading: bizLoading } = useQuery({
    queryKey: businessCatalogQueryKeys.publicBusiness(id ?? ""),
>>>>>>> theirs
    queryFn: async () => {
      if (!id) return null;
      try {
        const data = await BusinessService.getBusinessById(id);
        if (!data || (data.status && data.status !== ALERT_STATUS.ACTIVE)) return null;

        return {
          id: data.id,
          name: data.name,
          category: data.category,
          logo: data.logo_url || null,
          capa: data.banner_url || null,
          neighborhood: data.location?.name || null,
          description: data.description || null,
          slug: data.slug,
          nicho: data.category,
          city: data.location?.name || data.geographic_path?.split('/').at(-1),
          is_premium: data.is_premium,
        } as Biz;
      } catch (error) {
        // Inexistente e indisponivel; falha de leitura e erro, nao vazio.
        if (error instanceof BusinessNotFoundError) return null;
        throw error;
      }
    },
    enabled: !!id,
  });

  // Busca/categoria filtram no servidor antes da paginação: filtrar
  // só as páginas carregadas devolvia "nenhum item" para item que
  // existe numa página ainda não buscada.
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const {
    data: productCategories,
    isError: categoriesError,
    refetch: refetchCategories,
  } = useQuery({
    queryKey: ["business", "catalog-categories", id],
    queryFn: () => BusinessService.getProductCategories(id!),
    enabled: !!id,
  });
  const categories = ["todas", ...(productCategories ?? [])];
  // Categoria da URL vale mesmo se os chips ainda não carregaram ou a
  // leitura de categorias falhou: cair para "todas" calado mostraria
  // itens fora do filtro pedido.
  const selectedCategory = categoryParam || "todas";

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

  const filtersRef = useRef({ search: debouncedSearch, category: selectedCategory });
  filtersRef.current = { search: debouncedSearch, category: selectedCategory };
  const requestSeqRef = useRef(0);

  const fetchPage = useCallback(
    async (pageNum: number) => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      setProductsError(false);
      try {
        if (!id) {
          appendItems([], pageNum === 0);
          return;
        }

        const data = await BusinessService.getProductsPage(
          id,
          pageNum,
          PAGE_SIZE,
          filtersRef.current,
        );
        // Resposta de filtro/página anterior não appenda na lista nova.
        if (seq !== requestSeqRef.current) return;
        const mappedProducts: Product[] = data.map((product) => ({
          id: product.id,
          name: product.name,
          description: product.description || null,
          price: typeof product.price === "number" ? product.price : null,
          image_url: product.image_url || null,
          category: product.category || "geral",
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
      } catch (error) {
        if (seq !== requestSeqRef.current) return;
        // Erro de leitura nao e catalogo vazio: nao appenda pagina vazia.
        logger.error("Failed to load public catalog page", error as Error, {
          page: "EmpresaCatalogoPublicoPage",
          action: "fetchPage",
          businessId: id,
        });
        setProductsError(true);
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setInitialLoading(false);
        }
      }
    },
    [id, setLoading, setInitialLoading, appendItems],
  );

  useEffect(() => {
    if (!id) return;
    reset();
    void fetchPage(0);
    // reset/fetchPage estáveis por id; o gatilho é o filtro mudar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, debouncedSearch, selectedCategory]);
  useEffect(() => {
    if (page > 0) void fetchPage(page);
  }, [fetchPage, page]);

  const onLoadMore = useCallback(() => nextPage(), [nextPage]);
  const { sentinelRef } = useInfiniteScroll({ hasMore, loading, onLoadMore });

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
            Houve uma falha ao buscar esta empresa. Isso não significa que ela
            não exista ou esteja indisponível.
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
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar no catálogo..."
            className="pl-9 h-9"
          />
        </div>

        <div className="mt-3 flex gap-2 overflow-x-auto scrollbar-hide pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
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

        {categoriesError && (
          <div className="mt-2 flex items-center gap-2 text-xs" role="alert">
            <span className="text-muted-foreground">
              Não foi possível carregar as categorias.
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void refetchCategories()}
            >
              Tentar novamente
            </Button>
          </div>
        )}

        <div className="mt-4 space-y-3">
          {initialLoading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-24 rounded-2xl" />
            ))
          ) : productsError && products.length === 0 ? (
            <div className="text-center py-12 text-sm" role="alert">
              <p className="font-medium">Não foi possível carregar os itens</p>
              <p className="mt-1 text-muted-foreground">
                Houve uma falha ao buscar o catálogo. Isso não significa que
                ele esteja vazio.
              </p>
              <Button className="mt-4" onClick={() => void fetchPage(0)}>
                Tentar novamente
              </Button>
            </div>
          ) : products.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground text-sm">
              Nenhum item encontrado
              {selectedCategory !== "todas" ? ` em "${selectedCategory}"` : ""}.
            </div>
          ) : (
            products.map((p) => (
              <CatalogProductCard key={p.id} product={p} />
            ))
          )}

          {productsError && products.length > 0 && (
            <div className="text-center py-4 text-sm" role="alert">
              <p className="text-muted-foreground">
                Não foi possível carregar mais itens.
              </p>
              <Button
                className="mt-2"
                variant="outline"
                onClick={() => void fetchPage(page)}
              >
                Tentar novamente
              </Button>
            </div>
          )}

          {loading && !initialLoading && (
            <div className="flex justify-center py-4">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          )}
          <div ref={sentinelRef} className="h-1" />
        </div>
      </div>
    </div>
  );
}
