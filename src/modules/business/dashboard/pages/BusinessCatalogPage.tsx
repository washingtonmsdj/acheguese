import { useState } from "react";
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
  type BusinessCatalogItem,
  type CatalogInput,
} from "@/core/business/services/businessCatalogService";
import { businessGalleryService } from "@/core/business/services/BusinessGalleryService";
import { businessCatalogQueryKeys } from "@/core/business/services/businessCatalogQueryKeys";
import { Button } from "@/shared/components/ui/button";
<<<<<<< ours
import { formatBrl, formatBrlInput, parseBrlInput } from "@/shared/utils/currency";
=======
import {
  centsToBrlAmount,
  formatBrl,
  formatBrlForInput,
  parseBrlInputToCents,
} from "@/shared/utils/currency";
>>>>>>> theirs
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
import { resolveMediaAssetSource } from "@/shared/media/mediaAssetReference";
import "./BusinessCatalogPage.css";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
<<<<<<< ours
import {
  formatCatalogPriceInput,
  parseCatalogPriceInput,
} from "@/core/business/utils/catalogPrice";
=======
import { matchesSearchText } from "@/shared/utils/textUtils";
>>>>>>> theirs

const EMPTY_ITEM: CatalogInput = {
  kind: "product",
  name: "",
  description: "",
  price: null,
  active: true,
  category: "",
  image: null,
};
function catalogPrice(price: number | null) {
  return price === null || !Number.isFinite(price) || price < 0
    ? "Consultar preço"
    : price === 0
      ? "Gratuito"
      : formatBrl(price);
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
    <BusinessCatalogView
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
      photosError={
        gallery.error
          ? getFriendlyErrorMessage(
              gallery.error,
              "Não foi possível carregar as fotos da galeria.",
            )
          : undefined
      }
      onRetryPhotos={() => void gallery.refetch()}
      onSave={async (input, id) => {
        await businessCatalogService.save(businessId, input, id);
        await refresh();
      }}
      onToggleActive={async (item, active) => {
        await businessCatalogService.setActive(businessId, item, active);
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
  photosError?: string;
  onRetryPhotos?: () => void;
  isLoading?: boolean;
  error?: string;
  onRetry?: () => void;
  onSave: (input: CatalogInput, id?: string) => Promise<void>;
  onToggleActive: (
    item: BusinessCatalogItem,
    active: boolean,
  ) => Promise<void>;
  onRemove: (item: BusinessCatalogItem) => Promise<void>;
}

export function BusinessCatalogView({
  showIdentity = true,
  business,
  publicUrl,
  items,
  photos = [],
  photosError,
  onRetryPhotos,
  isLoading,
  error,
  onRetry,
  onSave,
  onToggleActive,
  onRemove,
}: CatalogViewProps) {
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");
  const [sort, setSort] = useState("recent");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [editing, setEditing] = useState<BusinessCatalogItem | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CatalogInput>(EMPTY_ITEM);
  const [price, setPrice] = useState("");
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState("");
  const [removing, setRemoving] = useState<BusinessCatalogItem | null>(null);
  const filtered = items
    .filter(
      (item) =>
        (kind === "all" || item.kind === kind) &&
        matchesSearchText(
          `${item.name} ${item.description} ${item.category}`,
          search,
        ),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name, "pt-BR")
        : b.createdAt.localeCompare(a.createdAt),
    );
  // A prévia corta em 4 ativos; o total só é afirmado com leitura assentada.
  const activeCount = items.filter((item) => item.active).length;
  const previewTruncated = !isLoading && !error && activeCount > 4;
  const startEditing = (item: BusinessCatalogItem | null) => {
    setEditing(item);
    setDraft(item ?? { ...EMPTY_ITEM });
<<<<<<< ours
<<<<<<< ours
    setPrice(formatCatalogPriceInput(item?.price ?? null));
=======
    setPrice(
      item?.price == null || !Number.isFinite(item.price) || item.price < 0
        ? ""
        : formatBrlInput(item.price),
    );
>>>>>>> theirs
=======
    setPrice(item?.price == null ? "" : formatBrlForInput(item.price));
>>>>>>> theirs
    setFormError("");
    setOpen(true);
  };
  const run = async (action: () => Promise<void>, success: string) => {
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
              disabled={pending || isLoading || !!error}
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
          {isLoading ? (
            <p role="status">Carregando catálogo…</p>
          ) : error ? (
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
                      {item.kind === "product" ? "Produto" : "Serviço"}
                      {item.category ? ` · ${item.category}` : ""}
                    </span>
                    <div className="business-catalog__item-heading">
                      <h2>{item.name}</h2>
                    </div>
                    {item.description && <p>{item.description}</p>}
                    <div className="business-catalog__item-meta">
                      <strong>{catalogPrice(item.price)}</strong>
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
                      {item.active ? "Ativo" : "Inativo"}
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
                        <DropdownMenuItem onSelect={() => startEditing(item)}>
                          <Pencil size={16} aria-hidden="true" /> Editar item
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() =>
                            void run(
                              () => onToggleActive(item, !item.active),
                              item.active
                                ? "Item desativado."
                                : "Item ativado.",
                            )
                          }
                        >
                          {item.active ? "Desativar item" : "Ativar item"}
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setRemoving(item)}>
                          <Trash2 size={16} aria-hidden="true" /> Remover item
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <label>
                      <span>{item.active ? "Ativo" : "Inativo"}</span>
                      <Switch
                        checked={item.active}
                        disabled={pending}
                        aria-label={`Disponibilidade de ${item.name}`}
                        onCheckedChange={(active) =>
                          void run(
                            () => onToggleActive(item, active),
                            active ? "Item ativado." : "Item desativado.",
                          )
                        }
                      />
                    </label>
                    <div>
                      <Button
                        size="icon"
                        variant="outline"
                        aria-label={`Editar ${item.name}`}
                        disabled={pending}
                        onClick={() => startEditing(item)}
                      >
                        <Pencil size={17} />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Remover ${item.name}`}
                        disabled={pending}
                        onClick={() => setRemoving(item)}
                      >
                        <Trash2 size={17} />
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
                  ? `Mostrando 4 de ${activeCount} itens ativos nesta prévia.`
                  : "Apenas itens ativos são mostrados nesta prévia."}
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
                {items
                  .filter((item) => item.active)
                  .slice(0, 4)
                  .map((item) => (
                    <li key={`${item.kind}:${item.id}`}>
                      <CatalogImage item={item} />
                      <div>
                        <strong>{item.name}</strong>
                        <p>{catalogPrice(item.price)}</p>
                      </div>
                    </li>
                  ))}
              </ul>
              {!items.some((item) => item.active) && (
                <p>Nenhum item ativo no momento.</p>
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
          if (!pending) setOpen(value);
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
              if (pending) return;
<<<<<<< ours
<<<<<<< ours
              const parsed = parseCatalogPriceInput(price);
              if (parsed === undefined) {
                setFormError(
                  "Informe um preço válido, como 25,50 ou 1.234,56.",
                );
=======
              const parsed = price.trim() ? parseBrlInput(price) : null;
              if (price.trim() && (parsed === null || parsed < 0)) {
                setFormError("Informe um preço válido, como 25,50 ou 1.234,56.");
>>>>>>> theirs
=======
              const cents = price.trim() ? parseBrlInputToCents(price) : null;
              if (price.trim() && cents === null) {
                setFormError("Informe um preço válido, como 1.250,50.");
>>>>>>> theirs
                return;
              }
              const parsed = cents === null ? null : centsToBrlAmount(cents);
              setFormError("");
              if (
                await run(
                  () => onSave({ ...draft, price: parsed }, editing?.id),
                  "Item salvo.",
                )
              )
                setOpen(false);
            }}
          >
            <label>
              Tipo
              <select
                value={draft.kind}
                disabled={!!editing || pending}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    kind: e.target.value as CatalogInput["kind"],
                    image: null,
                    category: "",
                  })
                }
              >
                <option value="product">Produto</option>
                <option value="service">Serviço</option>
              </select>
            </label>
            <label>
              Nome
              <Input
                required
                maxLength={120}
                value={draft.name}
                disabled={pending}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label>
              Descrição curta
              <Textarea
                maxLength={500}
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
            {draft.kind === "product" && (
              <>
                <label>
                  Categoria (opcional)
                  <Input
                    maxLength={80}
                    value={draft.category}
                    disabled={pending}
                    onChange={(e) =>
                      setDraft({ ...draft, category: e.target.value })
                    }
                  />
                </label>
                <label>
                  Foto da galeria (opcional)
                  <select
                    value={draft.image ?? ""}
                    disabled={pending || !!photosError}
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
                {photosError ? (
                  <div role="alert">
                    <p className="business-catalog__hint">
                      Não foi possível carregar as fotos da galeria — isto
                      não significa que a galeria esteja vazia. A foto atual
                      do item é mantida se você salvar sem alterá-la.
                    </p>
                    {onRetryPhotos ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={pending}
                        onClick={onRetryPhotos}
                      >
                        Tentar carregar as fotos novamente
                      </Button>
                    ) : null}
                  </div>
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
                onCheckedChange={(active) => setDraft({ ...draft, active })}
              />
            </label>
            {formError && <p role="alert">{formError}</p>}
            <footer>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => setOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={pending || !draft.name.trim()}>
                {pending ? "Salvando…" : "Salvar item"}
              </Button>
            </footer>
          </form>
        </DialogContent>
      </Dialog>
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
              “{removing?.name}” será removido do catálogo. Você também pode
              apenas desativá-lo para mantê-lo cadastrado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={async (event) => {
                event.preventDefault();
                if (
                  removing &&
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

function CatalogImage({ item }: { item: BusinessCatalogItem }) {
  const source = resolveMediaAssetSource(item.image);
  const Icon = item.kind === "service" ? Wrench : Package;
  return (
    <div className="business-catalog__image">
      {source ? (
        <img src={source} alt="" loading="lazy" />
      ) : (
        <Icon size={24} aria-hidden="true" />
      )}
    </div>
  );
}
