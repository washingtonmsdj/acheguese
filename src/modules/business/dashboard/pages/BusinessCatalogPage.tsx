import { useState } from "react";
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
  type BusinessCatalogItem,
  type CatalogInput,
} from "@/core/business/services/businessCatalogService";
import { businessGalleryService } from "@/core/business/services/BusinessGalleryService";
import { formatBrl } from "@/shared/utils/currency";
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
import { resolveMediaAssetSource } from "@/shared/media/mediaAssetReference";
import "./BusinessCatalogPage.css";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
import {
  formatCatalogPriceInput,
  parseCatalogPriceInput,
} from "@/core/business/utils/catalogPrice";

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
    queryKey: ["business", "catalog", businessId],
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
        queryKey: ["business", "catalog", businessId],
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
  const [price, setPrice] = useState("");
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState("");
  const [removing, setRemoving] = useState<BusinessCatalogItem | null>(null);
  const filtered = items
    .filter(
      (item) =>
        (kind === "all" || item.kind === kind) &&
        `${item.name} ${item.description} ${item.category}`
          .toLocaleLowerCase("pt-BR")
          .includes(search.trim().toLocaleLowerCase("pt-BR")),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name, "pt-BR")
        : b.createdAt.localeCompare(a.createdAt),
    );
  const startEditing = (item: BusinessCatalogItem | null) => {
    setEditing(item);
    setDraft(item ?? { ...EMPTY_ITEM });
    setPrice(formatCatalogPriceInput(item?.price ?? null));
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
      <header className="biz-page-head">
        <div>
          <h1 className="business-management-title">Produtos e serviços</h1>
          <p className="biz-lead">O que você vende ou faz. Dá para deixar sem preço.</p>
        </div>
        <button
          type="button"
          className="biz-button"
          onClick={() => startEditing(null)}
          disabled={pending || isLoading || !!error}
        >
          <Plus aria-hidden="true" /> Adicionar item
        </button>
      </header>

      {isLoading ? (
        <p className="biz-hint" role="status">Carregando catálogo…</p>
      ) : error ? (
        <div role="alert">
          <p>Não foi possível carregar o catálogo. Seus itens continuam salvos.</p>
          <button type="button" className="biz-link" onClick={onRetry}>Tentar novamente</button>
        </div>
      ) : items.length === 0 ? (
        <div className="business-catalog__empty">
          <Package aria-hidden="true" />
          <h2 className="biz-heading">Seu catálogo começa aqui</h2>
          <p>Coloque primeiro o que mais sai. Um item já aparece na sua página.</p>
        </div>
      ) : (
        <>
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
                    aria-label={`Editar ${item.name}`}
                    disabled={pending}
                    onClick={() => startEditing(item)}
                  >
                    <CatalogImage item={item} />
                    <span>
                      <strong>{item.name}</strong>
                      <span>{catalogPrice(item.price)}</span>
                      <small>
                        {item.active
                          ? [item.kind === "product" ? "Produto" : "Serviço", item.category].filter(Boolean).join(", ")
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
                        active ? "Item na sua página." : "Item escondido da sua página.",
                      )
                    }
                  />
                  <button
                    type="button"
                    className="business-catalog__remove"
                    aria-label={`Remover ${item.name}`}
                    disabled={pending}
                    onClick={() => setRemoving(item)}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!pending) setOpen(value);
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
              if (pending) return;
              const parsed = parseCatalogPriceInput(price);
              if (parsed === undefined) {
                setFormError(
                  "Informe um preço válido, como 25,50 ou 1.234,56.",
                );
                return;
              }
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
              Preço em reais (opcional)
              <Input
                inputMode="decimal"
                placeholder="Vazio: consultar preço"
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
                    disabled={pending}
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
                <p className="biz-hint">
                  As fotos vêm da sua galeria, na aba Fotos.
                </p>
              </>
            )}
            <label className="business-catalog__availability">
              Mostrar na página
              <Switch
                checked={draft.active}
                disabled={pending}
                onCheckedChange={(active) => setDraft({ ...draft, active })}
              />
            </label>
            {formError ? <p className="biz-error" role="alert">{formError}</p> : null}
            <footer className="biz-actions">
              <button type="button" className="biz-button" data-quiet disabled={pending} onClick={() => setOpen(false)}>
                Cancelar
              </button>
              <button type="submit" className="biz-button" disabled={pending || !draft.name.trim()}>
                {pending ? "Salvando…" : "Salvar item"}
              </button>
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
              “{removing?.name}” sai do catálogo de vez. Se for só por
              um tempo, você pode apenas esconder da página.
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
    <span className="business-catalog__image">
      {source ? (
        <img src={source} alt="" loading="lazy" />
      ) : (
        <Icon size={24} aria-hidden="true" />
      )}
    </span>
  );
}
