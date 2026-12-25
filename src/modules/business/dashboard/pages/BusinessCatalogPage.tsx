import { useId, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Package, Plus, Search, Trash2, Wrench } from "lucide-react";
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
import { catalogPriceLabel } from "@/shared/components/catalogo/catalogPrice";
import { resolveProductPrice } from "@/shared/utils/currency";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Switch } from "@/shared/components/ui/switch";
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
  const categoryListId = useId().replace(/:/g, "");
  const suggestions = categorySuggestions(items);
  const filtered = items
    .filter((item) => matchesCatalogFilter(item, search, kind))
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name, "pt-BR") || compareCatalogRecent(a, b)
        : compareCatalogRecent(a, b),
    );
  // As telas públicas só leem produtos: serviço ativo não tem vitrine, e a
  // página do gestor avisa em vez de prometer.
  const activeServices = items.filter(
    (item) => item.active && item.kind === "service",
  ).length;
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
      <header className="biz-page-head">
        <div>
          <h1 className="business-management-title">Produtos e serviços</h1>
          <p className="biz-lead">O que você vende ou faz. Dá para deixar sem preço.</p>
        </div>
        <button
          type="button"
          className="biz-button"
          onClick={() => startEditing(null)}
          disabled={pending || isLoading || blockingError}
        >
          <Plus aria-hidden="true" /> Adicionar item
        </button>
      </header>

      {isLoading ? (
        <p className="biz-hint" role="status">Carregando catálogo…</p>
      ) : blockingError ? (
        <div role="alert">
          <p>Não foi possível carregar o catálogo. Seus itens continuam salvos.</p>
          <button type="button" className="biz-link" onClick={onRetry}>Tentar novamente</button>
        </div>
      ) : items.length === 0 ? (
        <div className="business-catalog__empty">
          <Package aria-hidden="true" />
          <h2 className="biz-heading">Seu catálogo começa aqui</h2>
          <p>Coloque primeiro o que mais sai. Um produto já aparece na sua página.</p>
        </div>
      ) : (
        <>
          {staleError ? (
            <div role="alert" className="mb-4">
              <p>Não deu para atualizar. Estes são os últimos itens carregados.</p>
              <button type="button" className="biz-link" onClick={onRetry}>Tentar novamente</button>
            </div>
          ) : null}
          <div className="business-catalog__filters">
            <label className="business-catalog__search">
              <Search aria-hidden="true" />
              <Input
                type="search"
                aria-label="Buscar produtos e serviços"
                placeholder="Buscar no catálogo"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <select
              aria-label="Filtrar por tipo"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="all">Tudo</option>
              <option value="product">Produtos</option>
              <option value="service">Serviços</option>
            </select>
            <select
              aria-label="Ordenar catálogo"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="recent">Mais recentes</option>
              <option value="name">Ordem alfabética</option>
            </select>
          </div>
          <div className="business-catalog__count">
            <p className="biz-hint" aria-live="polite">
              {filtered.length} {filtered.length === 1 ? "item" : "itens"}
            </p>
            {search.trim() || kind !== "all" ? (
              <button
                type="button"
                className="biz-link"
                onClick={() => {
                  setSearch("");
                  setKind("all");
                }}
              >
                Limpar filtros
              </button>
            ) : null}
          </div>
          {filtered.length === 0 ? (
            <p>Nada com esse nome ou tipo.</p>
          ) : (
            <ul className="business-catalog__list">
              {filtered.map((item) => (
                <li key={`${item.kind}:${item.id}`} data-active={item.active}>
                  <button
                    type="button"
                    className="business-catalog__item"
                    data-kind={item.kind}
                    aria-label={`Editar item: ${item.name}`}
                    disabled={pending}
                    onClick={() => startEditing(item)}
                  >
                    <CatalogImage item={item} />
                    <span>
                      <strong>{item.name}</strong>
                      <span>
                        {catalogDisplayPrice(item)}
                        {activePromotionalPrice(item) !== null && item.price !== null ? (
                          <s>{catalogPriceLabel(item.price)}</s>
                        ) : null}
                        {item.featured ? (
                          <b className="business-catalog__badge">Destaque</b>
                        ) : null}
                      </span>
                      {/* A busca olha a descrição: sem ela, o item aparece sem o termo. */}
                      {search.trim() && item.description ? (
                        <small className="line-clamp-2">{item.description}</small>
                      ) : null}
                      <small>
                        {item.active
                          ? [catalogKindLabel(item.kind), item.category].filter(Boolean).join(", ")
                          : "Escondido da sua página"}
                      </small>
                    </span>
                  </button>
                  <Switch
                    checked={item.active}
                    disabled={pending}
                    aria-label={`Mostrar ${item.name} na página`}
                    onCheckedChange={(active) =>
                      void run(
                        () => onSave({ ...item, active }, item.id),
                        active
                          ? item.kind === "product"
                            ? "Item na sua página."
                            : "Serviço ativado."
                          : "Item escondido da sua página.",
                      )
                    }
                  />
                  <button
                    type="button"
                    className="business-catalog__remove"
                    aria-label={`Remover item: ${item.name}`}
                    disabled={pending}
                    onClick={() => setRemoving(item)}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {activeServices > 0 ? (
            <p className="biz-hint mt-4">
              Os serviços ficam guardados aqui, mas ainda não aparecem na sua página.
            </p>
          ) : null}
        </>
      )}
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (value) setOpen(true);
          else requestCloseForm();
        }}
      >
        <DialogContent className="business-catalog__dialog biz-scope">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle>
              {editing ? "Editar item" : "Adicionar produto ou serviço"}
            </DialogTitle>
            <DialogDescription>
              Só o nome é obrigatório.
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
              Preço em reais (opcional)
              <Input
                inputMode="decimal"
                placeholder="Vazio: consultar preço"
                value={price}
                disabled={pending}
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
            {editing &&
              (editing.featured ||
                editing.promotion ||
                editing.promotionalPrice != null) && (
                <p className="biz-hint">
                  Na sua página:{" "}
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
                    .join(" e ")}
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
                <p className="biz-hint" role={photosLoading ? "status" : undefined}>
                  {photosLoading
                    ? "Carregando fotos da galeria…"
                    : "As fotos vêm da sua galeria, na aba Fotos."}
                </p>
              </>
            )}
            <label className="business-catalog__availability">
              Mostrar na página
              <Switch
                checked={draft.active}
                disabled={pending}
                aria-label="Disponível"
                onCheckedChange={(active) => setDraft({ ...draft, active })}
              />
            </label>
            {editingStale ? (
              <div role="alert">
                <p>
                  {currentEditing
                    ? "Este item mudou em outra tela. Recarregue antes de salvar para não apagar a outra alteração."
                    : "Este item não está mais no catálogo. Ele pode ter sido removido em outra sessão."}
                </p>
                {currentEditing ? (
                  <button type="button" className="biz-link" onClick={() => startEditing(currentEditing)}>
                    Recarregar item
                  </button>
                ) : null}
              </div>
            ) : null}
            {formError ? <p className="biz-error" role="alert">{formError}</p> : null}
            <footer className="biz-actions">
              <button type="button" className="biz-button" data-quiet disabled={pending} onClick={requestCloseForm}>
                Cancelar
              </button>
              <button type="submit" className="biz-button" disabled={pending || editingStale || !draft.name.trim()}>
                {pending ? "Salvando…" : "Salvar item"}
              </button>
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
                : `“${currentRemoving?.name ?? removing?.name}” sai do catálogo de vez.${
                    removingChanged
                      ? " Ele foi alterado em outra tela desde que você abriu esta confirmação."
                      : ""
                  } Se for só por um tempo, você pode apenas esconder da página.`}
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
      <p className="biz-hint" role="alert">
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
    <span className="business-catalog__image">
      {source && !image.failed ? (
        <img src={source} alt="" loading="lazy" onError={image.onError} />
      ) : (
        <Icon size={24} aria-hidden="true" />
      )}
    </span>
  );
}
