import { useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Package,
  Plus,
  Search,
  Pencil,
  Trash2,
  Eye,
  Wrench,
  Info,
  SlidersHorizontal,
  MoreVertical,
} from "lucide-react";
import { toast } from "sonner";
import { useActiveBusinessDashboardContext } from "../businessDashboardContext";
import {
  BusinessManagementIdentity,
  type BusinessManagementIdentityData,
} from "../components/BusinessManagementIdentity";
import {
  businessCatalogService,
  CATALOG_PRICE_MAX,
  CATALOG_FIELD_LIMITS,
  type BusinessCatalogItem,
  type CatalogInput,
} from "@/core/business/services/businessCatalogService";
import { businessGalleryService } from "@/core/business/services/BusinessGalleryService";
import { businessCatalogQueryKeys } from "@/core/business/services/businessCatalogQueryKeys";
import { Button } from "@/shared/components/ui/button";
import { catalogPriceLabel } from "@/shared/components/catalogo/catalogPrice";
import { resolveProductPrice } from "@/shared/utils/currency";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Switch } from "@/shared/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/shared/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/shared/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/shared/components/ui/alert-dialog";
import { useImageLoadFailure } from "@/shared/hooks/useImageLoadFailure";
import { resolveMediaAssetSource } from "@/shared/media/mediaAssetReference";
import "./BusinessCatalogPage.css";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
import {
  formatCatalogPriceInput,
  parseCatalogPriceInput,
} from "@/core/business/utils/catalogPrice";
import {
  catalogActiveLabel,
  catalogKindLabel,
  matchesBusinessCatalogSearch,
} from "./BusinessCatalogPage.search";

const EMPTY_ITEM: CatalogInput = {
  kind: "product",
  name: "",
  description: "",
  price: null,
  active: true,
  category: "",
  image: null,
};
// Busca do gestor insensível a acento/caixa: "acai" acha "Açaí" e
// "máquina" acha "maquina" — sem isso o vazio afirmado era falso.
function foldCatalogSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}
function foldCategoryKey(category: string) {
  return foldCatalogSearchText(category.trim().replace(/\s+/g, " "));
}
// Ordem "recentes" única (SSOT) da lista do gestor e da prévia: sem ela a
// prévia usava a ordem bruta de list() (produtos antes de serviços) e um
// serviço recém-criado nunca entrava nos 4 da prévia. Empate de data tem
// desempate total (nome/tipo/id) para a ordem não depender da entrada.
function compareCatalogRecent(
  a: BusinessCatalogItem,
  b: BusinessCatalogItem,
): number {
  // Instante real (offset diferente ordena errado em texto); data
  // ausente/inválida nunca é recente inventado — vai por último.
  const aTime = Date.parse(a.createdAt);
  const bTime = Date.parse(b.createdAt);
  const aValid = Number.isFinite(aTime);
  const bValid = Number.isFinite(bTime);
  if (aValid && bValid && aTime !== bTime) return bTime - aTime;
  if (aValid !== bValid) return aValid ? -1 : 1;
  return (
    a.name.localeCompare(b.name, "pt-BR") ||
    a.kind.localeCompare(b.kind) ||
    a.id.localeCompare(b.id)
  );
}

// Categorias já usadas nos produtos, uma por identidade dobrada
// (caixa/acento/espaço — mesma dobra do catálogo público, 326A):
// sugerir a grafia existente no formulário impede nascer variante
// nova ("bebidas" ao lado de "Bebidas") a cada cadastro. "todas" é
// o sentinela do filtro público e nunca é sugerida (320A).
function categorySuggestions(items: BusinessCatalogItem[]) {
  const byKey = new Map<string, string>();
  for (const item of items) {
    if (item.kind !== "product") continue;
    const label = item.category.trim().replace(/\s+/g, " ");
    const key = foldCategoryKey(label);
    if (key && key !== "todas" && !byKey.has(key)) byKey.set(key, label);
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
function matchesCatalogFilter(
  item: Pick<
    BusinessCatalogItem,
    "kind" | "name" | "description" | "category" | "active"
  >,
  search: string,
  kind: string,
) {
  if (kind !== "all" && item.kind !== kind) return false;
  // Busca textual delega ao SSOT do catálogo (acento/caixa, multi-termo,
  // rótulos e ativo/inativo exatos) — uma implementação só, na lista e
  // na prova de visibilidade do item salvo.
  return matchesBusinessCatalogSearch(item, search);
}
function sameCatalogItem(a: BusinessCatalogItem, b: BusinessCatalogItem) {
  return (
    a.kind === b.kind &&
    a.name === b.name &&
    a.description === b.description &&
    a.price === b.price &&
    a.active === b.active &&
    a.category === b.category &&
    a.image === b.image
  );
}
// Acima deste tamanho a descrição não cabe nas 2 linhas da lista e
// ganha "Ver descrição completa" — sem isso o restante (inclusive o
// termo que a busca encontrou) só aparece abrindo a edição do item.
const DESCRIPTION_EXPAND_THRESHOLD = 140;

/** Preço que o visitante vê: promocional em vigor (SSOT) ou regular. */
function catalogDisplayPrice(item: BusinessCatalogItem) {
  const { displayPrice } = resolveProductPrice(item.price, item.promotionalPrice);
  return catalogPriceLabel(displayPrice);
}
function activePromotionalPrice(item: BusinessCatalogItem): number | null {
  return resolveProductPrice(item.price, item.promotionalPrice).promotionalPrice;
}
export default function BusinessCatalogPage() {
  const { businessId, business, publicUrl } =
    useActiveBusinessDashboardContext();
  const client = useQueryClient();
  const catalog = useQuery({
    queryKey: businessCatalogQueryKeys.managerItems(businessId),
    queryFn: () => businessCatalogService.list(businessId),
  });
  const gallery = useQuery({
    queryKey: ["business-gallery-management", business.business_data_id],
    queryFn: () => businessGalleryService.list(business.business_data_id!),
    enabled: !!business.business_data_id,
  });
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({
        queryKey: businessCatalogQueryKeys.managerItems(businessId),
      }),
      client.invalidateQueries({
        queryKey: ["business", "products", businessId],
      }),
    ]);
  };
  return (
    // key por empresa: a shell mantém a página montada ao trocar de
    // empresa; sem isto busca/filtros/rascunho/diálogos da empresa
    // anterior vazam e um item novo nasceria na empresa errada.
    <BusinessCatalogView
      key={businessId}
      showIdentity={false}
      business={business}
      publicUrl={publicUrl}
      items={catalog.data ?? []}
      isLoading={catalog.isLoading}
      error={catalog.error ? getFriendlyErrorMessage(catalog.error, "Não foi possível carregar o catálogo.") : undefined}
      onRetry={() => void catalog.refetch()}
      photos={(gallery.data ?? []).map((photo) => ({
        value: photo.image_url,
        label: photo.caption || "Foto da galeria",
      }))}
      photosLoading={gallery.isLoading}
      onSave={async (input, id) => {
        await businessCatalogService.save(businessId, input, id);
        await refresh();
      }}
      onRemove={async (item) => {
        await businessCatalogService.remove(businessId, item);
        await refresh();
      }}
    />
  );
}

interface CatalogViewProps {
  showIdentity?: boolean;
  business: BusinessManagementIdentityData;
  publicUrl?: string | null;
  items: BusinessCatalogItem[];
  photos?: { value: string; label: string }[];
  photosLoading?: boolean;
  isLoading?: boolean;
  error?: string;
  onRetry?: () => void;
  onSave: (input: CatalogInput, id?: string) => Promise<void>;
  onRemove: (item: BusinessCatalogItem) => Promise<void>;
}

export function BusinessCatalogView({
  showIdentity = true,
  business,
  publicUrl,
  items,
  photos = [],
  photosLoading,
  isLoading,
  error,
  onRetry,
  onSave,
  onRemove,
}: CatalogViewProps) {
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");
  const [sort, setSort] = useState("recent");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [editing, setEditing] = useState<BusinessCatalogItem | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CatalogInput>(EMPTY_ITEM);
  const [initialDraft, setInitialDraft] = useState<CatalogInput>(EMPTY_ITEM);
  const [price, setPrice] = useState("");
  const [initialPrice, setInitialPrice] = useState("");
  const [discardOpen, setDiscardOpen] = useState(false);
  const [pending, setPending] = useState(false);
  // Guard síncrono da escrita em andamento: `pending` (state) só desabilita
  // após o commit, então duplo clique/Enter no mesmo tick enxergava
  // pending=false nos dois eventos e duplicava a criação do item.
  const writingRef = useRef(false);
  const [formError, setFormError] = useState("");
  const [removing, setRemoving] = useState<BusinessCatalogItem | null>(null);
  // Erro de atualização (refetch) com itens já provados não apaga o
  // catálogo: a lista continua e o erro vira aviso com retry. Só sem
  // nenhum item provado o erro bloqueia a tela.
  const blockingError = !!error && items.length === 0;
  const staleError = !!error && items.length > 0;
  const [expandedDescriptions, setExpandedDescriptions] = useState<
    ReadonlySet<string>
  >(new Set());
  const descriptionExpanded = (item: BusinessCatalogItem) =>
    expandedDescriptions.has(`${item.kind}:${item.id}`);
  const toggleDescription = (item: BusinessCatalogItem) =>
    setExpandedDescriptions((current) => {
      const next = new Set(current);
      const key = `${item.kind}:${item.id}`;
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const categoryListId = useId().replace(/:/g, "");
  const suggestions = categorySuggestions(items);
  const filtered = items
    .filter((item) => matchesCatalogFilter(item, search, kind))
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name, "pt-BR") || compareCatalogRecent(a, b)
        : compareCatalogRecent(a, b),
    );
  // As superfícies públicas (detalhe da empresa e catálogo público) só leem
  // produtos; serviço ativo não tem vitrine pública. A prévia espelha isso
  // em vez de prometer o serviço na página pública.
  const activeProducts = items
    .filter((item) => item.active && item.kind === "product")
    .sort(compareCatalogRecent);
  const activeServices = items.filter(
    (item) => item.active && item.kind === "service",
  ).length;
  // A prévia corta em 4 ativos; o total só é afirmado com leitura assentada.
  const previewTruncated =
    !isLoading && !error && activeProducts.length > 4;
  // Diálogo aberto sobre snapshot velho: se o item mudou/sumiu fora desta
  // tela (outra sessão/aba, refetch), salvar por cima apagaria a mudança
  // alheia em silêncio e remover confirmaria um fantasma. A lista já
  // provada (`items`) é a verdade; sem prova (loading/erro) nada se afirma.
  const itemsProven = !isLoading && !error;
  const currentEditing =
    editing && itemsProven
      ? (items.find(
          (item) => item.kind === editing.kind && item.id === editing.id,
        ) ?? null)
      : null;
  const draftPrice = parseCatalogPriceInput(price) ?? Number.NaN;
  const currentMatchesDraft =
    currentEditing !== null &&
    currentEditing.name === draft.name.trim() &&
    currentEditing.description === draft.description.trim() &&
    currentEditing.price === draftPrice &&
    currentEditing.active === draft.active &&
    currentEditing.category ===
      (draft.kind === "product" ? draft.category.trim() : "") &&
    currentEditing.image === (draft.kind === "product" ? draft.image : null);
  const editingStale =
    open &&
    editing !== null &&
    itemsProven &&
    !pending &&
    (currentEditing === null ||
      (!sameCatalogItem(currentEditing, editing) && !currentMatchesDraft));
  const currentRemoving =
    removing && itemsProven
      ? (items.find(
          (item) => item.kind === removing.kind && item.id === removing.id,
        ) ?? null)
      : null;
  const removingGone =
    removing !== null && itemsProven && !pending && currentRemoving === null;
  const removingChanged =
    removing !== null &&
    currentRemoving !== null &&
    !sameCatalogItem(currentRemoving, removing);
  const startEditing = (item: BusinessCatalogItem | null) => {
    const initial: CatalogInput = item
      ? {
          kind: item.kind,
          name: item.name,
          description: item.description,
          price: item.price,
          active: item.active,
          category: item.category,
          image: item.image,
        }
      : { ...EMPTY_ITEM };
    setEditing(item);
    setDraft(initial);
    setInitialDraft(initial);
    const initialPriceValue = formatCatalogPriceInput(item?.price ?? null);
    setPrice(initialPriceValue);
    setInitialPrice(initialPriceValue);
    setFormError("");
    setDiscardOpen(false);
    setOpen(true);
  };
  // Fechar o formulário (Cancelar, Esc, clique fora, X) com edição não salva
  // pede confirmação — mesmo padrão de Localização/Horários do gestor.
  const draftDirty =
    price !== initialPrice ||
    draft.kind !== initialDraft.kind ||
    draft.name !== initialDraft.name ||
    draft.description !== initialDraft.description ||
    draft.active !== initialDraft.active ||
    draft.category !== initialDraft.category ||
    draft.image !== initialDraft.image;
  const requestCloseForm = () => {
    if (pending) return;
    if (draftDirty) setDiscardOpen(true);
    else setOpen(false);
  };
  const run = async (action: () => Promise<void>, success: string) => {
    if (writingRef.current) return false;
    writingRef.current = true;
    setPending(true);
    try {
      await action();
      toast.success(success);
      return true;
    } catch (cause) {
      toast.error(
        getFriendlyErrorMessage(cause, "Não foi possível concluir. Tente novamente."),
      );
      return false;
    } finally {
      writingRef.current = false;
      setPending(false);
    }
  };
  return (
    <div className="business-catalog">
      {showIdentity ? <BusinessManagementIdentity business={business} publicUrl={publicUrl} /> : null}
      <div className="business-catalog__grid">
        <section className="business-catalog__panel">
          <header className="business-catalog__heading">
            <Package aria-hidden="true" />
            <div>
              <h1 className="business-management-title">Produtos e serviços</h1>
              <p>Gerencie os produtos e serviços que sua empresa oferece.</p>
            </div>
            <Button
              onClick={() => startEditing(null)}
              disabled={pending || isLoading || blockingError}
            >
              <Plus size={16} aria-hidden="true" />
              Adicionar item
            </Button>
          </header>
          <div
            className={`business-catalog__filters${filtersOpen ? " business-catalog__filters--open" : ""}`}
          >
            <label className="business-catalog__search">
              <Search size={16} aria-hidden="true" />
              <Input
                aria-label="Buscar produtos e serviços"
                placeholder="Buscar no catálogo..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <Button
              className="business-catalog__filter-toggle"
              variant="outline"
              size="icon"
              aria-label="Filtros do catálogo"
              data-active={kind !== "all"}
              aria-expanded={filtersOpen}
              aria-controls="business-catalog-filter-options"
              onClick={() => setFiltersOpen((value) => !value)}
            >
              <SlidersHorizontal size={18} aria-hidden="true" />
            </Button>
            <div
              id="business-catalog-filter-options"
              className="business-catalog__filter-options"
            >
              <select
                aria-label="Filtrar por tipo"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="all">Todos os tipos</option>
                <option value="product">Produtos</option>
                <option value="service">Serviços</option>
              </select>
              <select
                aria-label="Ordenar catálogo"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="recent">Mais recentes</option>
                <option value="name">Nome A–Z</option>
              </select>
            </div>
          </div>
          <div className="business-catalog__count">
            {/* Loading/erro não é catálogo vazio: sem contador até assentar. */}
            {!isLoading && !error && (
              <p aria-live="polite">
                {filtered.length} {filtered.length === 1 ? "item" : "itens"}
                {kind !== "all" &&
                  ` · ${kind === "product" ? "Produtos" : "Serviços"}`}
              </p>
            )}
            {(search.trim() || kind !== "all") && (
              <Button
                variant="ghost"
                onClick={() => {
                  setSearch("");
                  setKind("all");
                }}
              >
                Limpar filtros
              </Button>
            )}
          </div>
          {staleError && (
            <div role="alert">
              <p>
                Não foi possível atualizar o catálogo. Mostrando os itens já
                carregados.
              </p>
              <Button variant="outline" onClick={onRetry}>
                Tentar novamente
              </Button>
            </div>
          )}
          {isLoading ? (
            <p role="status">Carregando catálogo…</p>
          ) : blockingError ? (
            <div role="alert">
              <p>Não foi possível carregar o catálogo.</p>
              <Button variant="outline" onClick={onRetry}>
                Tentar novamente
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="business-catalog__empty">
              <Package size={32} aria-hidden="true" />
              <h2>
                {items.length
                  ? "Nenhum item encontrado"
                  : "Seu catálogo começa aqui"}
              </h2>
              <p>
                {items.length
                  ? "Tente outro nome ou tipo."
                  : "Cadastre seu primeiro produto ou serviço, sem precisar montar uma loja online."}
              </p>
            </div>
          ) : (
            <ul className="business-catalog__list">
              {filtered.map((item) => (
                <li key={`${item.kind}:${item.id}`}>
                  <CatalogImage item={item} />
                  <div className="business-catalog__copy">
                    <span>
                      {catalogKindLabel(item.kind)}
                      {item.category ? ` · ${item.category}` : ""}
                    </span>
                    <div className="business-catalog__item-heading">
                      <h2>{item.name}</h2>
                      {item.featured && (
                        <span className="business-catalog__badge">
                          Destaque
                        </span>
                      )}
                      {activePromotionalPrice(item) !== null && (
                        <span className="business-catalog__badge">
                          Promoção
                        </span>
                      )}
                    </div>
                    {item.description && (
                      <>
                        <p
                          className={
                            descriptionExpanded(item)
                              ? "business-catalog__description--expanded"
                              : undefined
                          }
                        >
                          {item.description}
                        </p>
                        {item.description.length >
                          DESCRIPTION_EXPAND_THRESHOLD && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="business-catalog__description-toggle"
                            aria-expanded={descriptionExpanded(item)}
                            aria-label={
                              descriptionExpanded(item)
                                ? `Mostrar menos da descrição de ${item.name}`
                                : `Ver descrição completa de ${item.name}`
                            }
                            onClick={() => toggleDescription(item)}
                          >
                            {descriptionExpanded(item)
                              ? "Mostrar menos"
                              : "Ver descrição completa"}
                          </Button>
                        )}
                      </>
                    )}
                    <div className="business-catalog__item-meta">
                      <strong>{catalogDisplayPrice(item)}</strong>
                      {activePromotionalPrice(item) !== null &&
                        item.price !== null && (
                          <span className="line-through">
                            {catalogPriceLabel(item.price)}
                          </span>
                        )}
                      <Button
                        className="business-catalog__quick-edit"
                        size="icon"
                        variant="ghost"
                        aria-label={`Editar item: ${item.name}`}
                        disabled={pending}
                        onClick={() => startEditing(item)}
                      >
                        <Pencil size={17} aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                  <div className="business-catalog__actions">
                    <span
                      className={`business-catalog__status${item.active ? " business-catalog__status--active" : ""}`}
                    >
                      {catalogActiveLabel(item.active)}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          className="business-catalog__item-menu"
                          size="icon"
                          variant="ghost"
                          disabled={pending}
                          aria-label={`Opções de ${item.name}`}
                        >
                          <MoreVertical size={18} aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className="business-catalog__menu-content"
                      >
                        <DropdownMenuItem
                          aria-label={`Editar item: ${item.name}`}
                          onSelect={() => startEditing(item)}
                        >
                          <Pencil size={16} aria-hidden="true" /> Editar item
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          aria-label={`${item.active ? "Desativar" : "Ativar"} item: ${item.name}`}
                          onSelect={() =>
                            void run(
                              () =>
                                onSave(
                                  { ...item, active: !item.active },
                                  item.id,
                                ),
                              item.active
                                ? "Item desativado."
                                : "Item ativado.",
                            )
                          }
                        >
                          {item.active ? "Desativar item" : "Ativar item"}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          aria-label={`Remover item: ${item.name}`}
                          onSelect={() => setRemoving(item)}
                        >
                          <Trash2 size={16} aria-hidden="true" /> Remover item
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <label>
                      <span>{catalogActiveLabel(item.active)}</span>
                      <Switch
                        checked={item.active}
                        disabled={pending}
                        aria-label={`Disponibilidade de ${item.name}`}
                        onCheckedChange={(active) =>
                          void run(
                            () => onSave({ ...item, active }, item.id),
                            active ? "Item ativado." : "Item desativado.",
                          )
                        }
                      />
                    </label>
                    <div>
                      <Button
                        size="icon"
                        variant="outline"
                        aria-label={`Editar item: ${item.name}`}
                        disabled={pending}
                        onClick={() => startEditing(item)}
                      >
                        <Pencil size={17} aria-hidden="true" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Remover item: ${item.name}`}
                        disabled={pending}
                        onClick={() => setRemoving(item)}
                      >
                        <Trash2 size={17} aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="business-catalog__note">
            <Info size={17} aria-hidden="true" />
            <p>
              As alterações são salvas por item. Preço vazio significa
              “Consultar preço”; zero significa “Gratuito”.
            </p>
          </div>
        </section>
        <aside className="business-catalog__panel business-catalog__preview">
          <header className="business-catalog__heading">
            <Eye aria-hidden="true" />
            <div>
              <h2>Pré-visualização do catálogo</h2>
              <p>
                {previewTruncated
                  ? `Mostrando 4 de ${activeProducts.length} produtos ativos nesta prévia.`
                  : "Apenas produtos ativos são mostrados nesta prévia."}
              </p>
            </div>
          </header>
          <BusinessManagementIdentity business={business} />
          {isLoading ? (
            <p role="status">Carregando prévia…</p>
          ) : error ? (
            <p>Prévia indisponível no momento.</p>
          ) : (
            <>
              <ul>
                {activeProducts.slice(0, 4).map((item) => (
                  <li key={`${item.kind}:${item.id}`}>
                    <CatalogImage item={item} />
                    <div>
                      <strong>{item.name}</strong>
                      <p>{catalogDisplayPrice(item)}</p>
                    </div>
                  </li>
                ))}
              </ul>
              {activeProducts.length === 0 && (
                <p>
                  {activeServices > 0
                    ? "Nenhum produto ativo na prévia pública."
                    : "Nenhum item ativo no momento."}
                </p>
              )}
              {activeServices > 0 && (
                <p>
                  {activeServices === 1
                    ? "1 serviço ativo ainda não aparece na página pública."
                    : `${activeServices} serviços ativos ainda não aparecem na página pública.`}
                </p>
              )}
            </>
          )}
          <div className="business-catalog__note">
            <Info size={17} aria-hidden="true" />
            <p>
              Use descrições claras e fotos reais. Serviços não precisam ter
              preço definido.
            </p>
          </div>
        </aside>
      </div>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (value) setOpen(true);
          else requestCloseForm();
        }}
      >
        <DialogContent className="business-catalog__dialog w-[calc(100%-24px)] max-w-[520px] bg-territory-surface">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle>
              {editing ? "Editar item" : "Adicionar produto ou serviço"}
            </DialogTitle>
            <DialogDescription>
              Preencha as informações que seus clientes precisam saber.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (pending || editingStale) return;
              // Sem maxLength: texto colado não é cortado em silêncio;
              // acima do limite o gestor vê o erro e nada é salvo.
              if (draft.name.trim().length > CATALOG_FIELD_LIMITS.name) {
                setFormError(
                  `O nome deve ter no máximo ${CATALOG_FIELD_LIMITS.name} caracteres.`,
                );
                return;
              }
              if (
                draft.description.trim().length >
                CATALOG_FIELD_LIMITS.description
              ) {
                setFormError(
                  `A descrição deve ter no máximo ${CATALOG_FIELD_LIMITS.description} caracteres.`,
                );
                return;
              }
              if (
                draft.category.trim().length > CATALOG_FIELD_LIMITS.category
              ) {
                setFormError(
                  `A categoria deve ter no máximo ${CATALOG_FIELD_LIMITS.category} caracteres.`,
                );
                return;
              }
              const parsed = parseCatalogPriceInput(price);
              if (parsed === undefined) {
                setFormError(
                  "Informe um preço válido, como 25,50 ou 1.234,56.",
                );
                return;
              }
              if (parsed !== null && parsed > CATALOG_PRICE_MAX) {
                setFormError(
                  "O preço máximo do catálogo é R$ 99.999.999,99. Confira o valor digitado.",
                );
                return;
              }
              setFormError("");
              if (
                await run(
                  () =>
                    onSave(
                      {
                        ...draft,
                        price: parsed,
                        // Serviço não tem categoria/foto: o rascunho as
                        // preserva p/ ida e volta de tipo, mas o payload
                        // enviado nunca as carrega.
                        ...(draft.kind === "service"
                          ? { category: "", image: null }
                          : {}),
                      },
                      editing?.id,
                    ),
                  "Item salvo.",
                )
              ) {
                // Sucesso tem de ser visível: se busca/filtro ativos
                // esconderiam o item gravado, limpa os filtros em vez de
                // deixar a lista afirmando que ele não existe.
                const saved = {
                  ...draft,
                  name: draft.name.trim(),
                  category: draft.category.trim(),
                };
                if (!matchesCatalogFilter(saved, search, kind)) {
                  setSearch("");
                  setKind("all");
                }
                setOpen(false);
              }
            }}
          >
            <label>
              Tipo
              <select
                value={draft.kind}
                disabled={!!editing || pending}
                onChange={(e) =>
                  // Trocar o tipo não descarta categoria/foto já
                  // digitadas: voltar p/ produto as restaura (o submit
                  // é quem não as envia p/ serviço).
                  setDraft({
                    ...draft,
                    kind: e.target.value as CatalogInput["kind"],
                  })
                }
              >
                <option value="product">{catalogKindLabel("product")}</option>
                <option value="service">{catalogKindLabel("service")}</option>
              </select>
            </label>
            <label>
              Nome
              <Input
                required
                value={draft.name}
                disabled={pending}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label>
              Descrição curta
              <Textarea
                rows={3}
                value={draft.description}
                disabled={pending}
                onChange={(e) =>
                  setDraft({ ...draft, description: e.target.value })
                }
              />
            </label>
            <label>
              Preço (opcional)
              <Input
                inputMode="decimal"
                placeholder="Consultar preço"
                value={price}
                disabled={pending}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
            {editing &&
              (editing.featured ||
                editing.promotion ||
                editing.promotionalPrice != null) && (
                <p className="business-catalog__hint">
                  Vitrine pública:{" "}
                  {[
                    editing.featured ? "item em destaque" : null,
                    activePromotionalPrice(editing) !== null
                      ? `preço promocional de ${catalogPriceLabel(activePromotionalPrice(editing))} em vigor`
                      : editing.promotionalPrice != null
                        ? `preço promocional de ${catalogPriceLabel(editing.promotionalPrice)} gravado, mas não vale como desconto`
                        : editing.promotion
                          ? "marcado como promoção, sem preço promocional"
                          : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  . Destaque e preço promocional não são editados aqui;
                  alterar o preço regular pode ativar ou encerrar o
                  desconto.
                </p>
              )}
            {draft.kind === "product" && (
              <>
                <label>
                  Categoria (opcional)
                  <Input
                    value={draft.category}
                    disabled={pending}
                    list={categoryListId}
                    onChange={(e) =>
                      setDraft({ ...draft, category: e.target.value })
                    }
                  />
                  <datalist id={categoryListId}>
                    {suggestions.map((category) => (
                      <option key={category} value={category} />
                    ))}
                  </datalist>
                </label>
                <label>
                  Foto da galeria (opcional)
                  <select
                    value={draft.image ?? ""}
                    disabled={pending || photosLoading}
                    onChange={(e) =>
                      setDraft({ ...draft, image: e.target.value || null })
                    }
                  >
                    <option value="">Sem foto</option>
                    {draft.image &&
                      !photos.some((photo) => photo.value === draft.image) && (
                        <option value={draft.image}>Foto atual</option>
                      )}
                    {photos.map((photo, index) => (
                      <option key={photo.value} value={photo.value}>
                        {index + 1}. {photo.label}
                      </option>
                    ))}
                  </select>
                </label>
                <SelectedPhotoPreview image={draft.image} />
                {photosLoading ? (
                  <p className="business-catalog__hint" role="status">
                    Carregando fotos da galeria…
                  </p>
                ) : (
                  <p className="business-catalog__hint">
                    Adicione fotos na seção Fotos da empresa para usá-las aqui.
                  </p>
                )}
              </>
            )}
            <label className="business-catalog__availability">
              Disponível
              <Switch
                checked={draft.active}
                disabled={pending}
                aria-label="Disponível"
                onCheckedChange={(active) => setDraft({ ...draft, active })}
              />
            </label>
            {editingStale && (
              <div role="alert">
                <p>
                  {currentEditing
                    ? "Este item foi alterado fora desta tela. Recarregue para ver a versão atual antes de salvar — salvar agora apagaria a outra alteração."
                    : "Este item não está mais no catálogo. Ele pode ter sido removido em outra sessão."}
                </p>
                {currentEditing && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => startEditing(currentEditing)}
                  >
                    Recarregar item
                  </Button>
                )}
              </div>
            )}
            {formError && <p role="alert">{formError}</p>}
            <footer>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={requestCloseForm}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={pending || editingStale || !draft.name.trim()}
              >
                {pending ? "Salvando…" : "Salvar item"}
              </Button>
            </footer>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar alterações?</AlertDialogTitle>
            <AlertDialogDescription>
              As alterações deste item ainda não foram salvas e serão perdidas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setDiscardOpen(false);
                setOpen(false);
              }}
            >
              Descartar alterações
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={!!removing}
        onOpenChange={(value) => {
          if (!value && !pending) setRemoving(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover este item?</AlertDialogTitle>
            <AlertDialogDescription>
              {removingGone
                ? `“${removing?.name}” não está mais no catálogo. Ele pode já ter sido removido em outra sessão.`
                : `“${currentRemoving?.name ?? removing?.name}” será removido do catálogo.${
                    removingChanged
                      ? " O item foi alterado fora desta tela desde que você abriu esta confirmação."
                      : ""
                  } Você também pode apenas desativá-lo para mantê-lo cadastrado.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending || removingGone}
              onClick={async (event) => {
                event.preventDefault();
                if (
                  removing &&
                  !removingGone &&
                  (await run(() => onRemove(removing), "Item removido."))
                )
                  setRemoving(null);
              }}
            >
              {pending ? "Removendo…" : "Remover item"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// Fotos sem legenda chegam ao seletor todas como "Foto da galeria":
// sem prévia, a escolha da foto do produto é no escuro e uma foto morta
// só aparece depois de salvar. A falha é chaveada pela URL — trocar a
// foto limpa o aviso sozinho.
function SelectedPhotoPreview({ image }: { image: string | null }) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  if (!image) return null;
  const source = resolveMediaAssetSource(image);
  if (!source || failedSource === source) {
    return (
      <p className="business-catalog__hint" role="alert">
        A foto selecionada não carregou. Escolha outra foto ou salve sem
        foto.
      </p>
    );
  }
  return (
    <img
      className="business-catalog__photo-preview"
      src={source}
      alt="Prévia da foto selecionada"
      onError={() => setFailedSource(source)}
    />
  );
}

function CatalogImage({ item }: { item: BusinessCatalogItem }) {
  const source = resolveMediaAssetSource(item.image);
  const image = useImageLoadFailure(source);
  const Icon = item.kind === "service" ? Wrench : Package;
  return (
    <div className="business-catalog__image">
      {source && !image.failed ? (
        <img src={source} alt="" loading="lazy" onError={image.onError} />
      ) : (
        <Icon size={24} aria-hidden="true" />
      )}
    </div>
  );
}
