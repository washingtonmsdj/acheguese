import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ImagePlus,
  Images,
  Loader2,
  MoreHorizontal,
  Star,
  Trash2,
} from "lucide-react";

import { businessManagementRoutes } from "@/core/business/utils/businessManagementRoutes";
import { useActiveBusinessDashboardContext } from "@/modules/business/dashboard/businessDashboardContext";
import { getBusinessStatusPresentation } from "../presentation/businessStatusPresentation";
import { useBusinessGallery } from "@/modules/business/dashboard/hooks/useBusinessGallery";
import { BusinessPhotoMutationStatus } from "@/modules/business/dashboard/components/BusinessPhotoMutationStatus";
import type { BusinessGalleryPhoto } from "@/core/business/services/BusinessGalleryService";
import { resolveMediaAssetSource } from "@/shared/media/mediaAssetReference";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/shared/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/shared/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/shared/components/ui/dropdown-menu";
import "./BusinessPhotosPage.css";

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

export default function BusinessPhotosPage() {
  const { businessId } = useActiveBusinessDashboardContext();
  // Trocar de empresa remonta a view: foto ampliada/diálogo de remoção e
  // refs da empresa anterior nunca vazam para a atual.
  return <BusinessPhotosView key={businessId} />;
}

function BusinessPhotosView() {
  const { businessId, business } = useActiveBusinessDashboardContext();
  const inputRef = useRef<HTMLInputElement>(null);
  const removalTriggerRef = useRef<HTMLButtonElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [viewingPhoto, setViewingPhoto] = useState<BusinessGalleryPhoto | null>(null);
  const [removingPhoto, setRemovingPhoto] = useState<BusinessGalleryPhoto | null>(null);
  const businessDataId = business.business_data_id;
  const gallery = useBusinessGallery(businessDataId, business.profile_id);
  const photos = gallery.query.data ?? [];
  const busy = gallery.upload.isPending || gallery.remove.isPending || gallery.feature.isPending || gallery.reorder.isPending;
  const addFiles = (files: FileList | File[]) => {
    if (busy || !gallery.query.isSuccess) return;
    const selected = Array.from(files);
    if (selected.some((file) => !ACCEPTED_TYPES.includes(file.type))) {
      toast.error("Selecione somente imagens JPG, PNG ou WEBP.");
      return;
    }
    if (selected.length + photos.length > gallery.maxPhotos) {
      toast.error(`Você pode adicionar mais ${gallery.maxPhotos - photos.length} fotos.`);
      return;
    }
    if (selected.length) gallery.upload.mutate(selected);
  };
  const onInput = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) addFiles(event.target.files);
    event.target.value = "";
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    addFiles(event.dataTransfer.files);
  };
  const movePhoto = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= photos.length) return;
    const reordered = [...photos];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    gallery.reorder.mutate(reordered.map((photo) => photo.id));
  };
  if (!businessDataId) {
    return (
      <section className="biz-section">
        <h1 className="business-management-title">Fotos da empresa</h1>
        <p className="biz-lead">Complete os dados principais antes de adicionar fotos.</p>
        <Link className="biz-link" to={businessManagementRoutes.edit(businessId)}>Ir para Editar empresa</Link>
      </section>
    );
  }

  return (
    <div className="business-photos-page">
      <header className="biz-page-head">
        <div>
          <h1 ref={headingRef} tabIndex={-1} className="business-management-title">Fotos da empresa</h1>
          <p className="biz-lead">Mostre o lugar, os produtos e quem trabalha com você.</p>
        </div>
        {gallery.query.isSuccess ? (
          <p className="biz-hint">{photos.length} de {gallery.maxPhotos} fotos</p>
        ) : null}
      </header>

      <section aria-label="Gerenciar fotos">
          <input ref={inputRef} type="file" multiple hidden accept="image/jpeg,image/png,image/webp" onChange={onInput} />
          {photos.length < gallery.maxPhotos ? (
            <div
              className="business-photo-upload"
              onDragOver={(event) => event.preventDefault()}
              onDrop={onDrop}
            >
              {gallery.upload.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ImagePlus aria-hidden="true" />}
              <div>
                <strong>{gallery.upload.isPending ? "Enviando fotos…" : "Coloque suas fotos aqui"}</strong>
                <span>JPG, PNG ou WEBP, até 5 MB cada</span>
              </div>
              <button type="button" className="biz-button" disabled={busy || !gallery.query.isSuccess} onClick={() => inputRef.current?.click()}>
                Selecionar fotos
              </button>
            </div>
          ) : <p className="business-photo-capacity" role="status">Você já tem {gallery.maxPhotos} fotos. Tire uma para colocar outra.</p>}

          {busy ? (
            <BusinessPhotoMutationStatus uploading={gallery.upload.isPending} />
          ) : null}

          {gallery.query.isPending ? (
            <div className="business-photo-loading"><Loader2 className="animate-spin" aria-hidden="true" /> Carregando galeria…</div>
          ) : gallery.query.isError ? (
            <div className="business-photo-error" role="alert">Não foi possível carregar as fotos.<button type="button" className="biz-link" onClick={() => gallery.query.refetch()}>Tentar novamente</button></div>
          ) : photos.length === 0 ? (
            <div className="business-photo-zero">
              <Camera aria-hidden="true" />
              <strong>Nenhuma foto ainda</strong>
              <span>Comece pela fachada: é por ela que o cliente reconhece o lugar.</span>
            </div>
          ) : (
            <>
            <p className="biz-hint mt-6">Toque na foto para ver maior. Em Organizar você escolhe a capa e a ordem.</p>
            <section aria-label="Galeria da empresa" className="business-photo-grid">
              {photos.map((photo, index) => (
                <PhotoTile
                  key={photo.id}
                  photo={photo}
                  index={index}
                  total={photos.length}
                  busy={busy}
                  onView={setViewingPhoto}
                  onMove={movePhoto}
                  onFeature={(id) => gallery.feature.mutate(id)}
                  onRemove={(id, trigger) => {
                    if (!busy) {
                      removalTriggerRef.current = trigger;
                      setRemovingPhoto(photos.find((photo) => photo.id === id) ?? null);
                    }
                  }}
                />
              ))}
            </section>
            </>
          )}

          {photos.length < 3 && gallery.query.isSuccess ? (
            <section className="biz-group" aria-labelledby="photo-tips-title">
              <h2 id="photo-tips-title" className="biz-heading">O que fotografar</h2>
              <ul className="business-photo-tips">
                <li>A fachada, de dia, vista da rua.</li>
                <li>Os produtos ou o serviço que mais saem.</li>
                <li>Quem atende. Peça licença antes de mostrar clientes.</li>
              </ul>
            </section>
          ) : null}
        </section>
      <Dialog open={Boolean(viewingPhoto)} onOpenChange={(open) => { if (!open) setViewingPhoto(null); }}>
        <DialogContent className="business-photo-dialog">
          <DialogTitle>Foto da empresa</DialogTitle>
          <DialogDescription>{viewingPhoto?.caption || business.name}</DialogDescription>
          {resolveMediaAssetSource(viewingPhoto?.image_url) ? <img src={resolveMediaAssetSource(viewingPhoto?.image_url)!} alt={viewingPhoto?.caption || `Foto de ${business.name}`} /> : null}
        </DialogContent>
      </Dialog>
      <AlertDialog open={Boolean(removingPhoto)} onOpenChange={(open) => { if (!open && !busy) setRemovingPhoto(null); }}>
        <AlertDialogContent
          className="business-photo-removal-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const trigger = removalTriggerRef.current;
            if (trigger?.isConnected && !trigger.disabled) trigger.focus();
            else headingRef.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Remover foto da galeria?</AlertDialogTitle>
            <AlertDialogDescription>
              {removingPhoto?.caption ? `Foto: ${removingPhoto.caption}. ` : ""}
              {business.status === "active"
                ? "A imagem deixará de aparecer na galeria pública. "
                : "A imagem será removida da galeria. "}
              Para adicioná-la novamente, será necessário reenviar o arquivo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Manter foto</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busy}
              onClick={async (event) => {
                // Nao fecha antes do resultado (I-E5), padrao
                // BusinessCatalogPage/OrderOperationsPanel: falha mantem
                // o dialogo aberto p/ retry (toast de erro vem do hook).
                event.preventDefault();
                if (!removingPhoto || busy) return;
                try {
                  await gallery.remove.mutateAsync(removingPhoto.id);
                  setRemovingPhoto(null);
                } catch {
                  // Dialogo permanece aberto p/ tentar de novo.
                }
              }}
            >
              {gallery.remove.isPending ? "Removendo…" : "Remover foto"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PhotoTile({ photo, index, total, busy, onMove, onFeature, onRemove, onView }: {
  photo: BusinessGalleryPhoto;
  index: number;
  total: number;
  busy: boolean;
  onMove: (index: number, direction: -1 | 1) => void;
  onFeature: (id: string) => void;
  onRemove: (id: string, trigger: HTMLButtonElement) => void;
  onView: (photo: BusinessGalleryPhoto) => void;
}) {
  const source = resolveMediaAssetSource(photo.image_url);
  return (
    <article className={`business-photo-tile ${photo.is_featured ? "is-featured" : ""}`}>
      <button type="button" className="business-photo-tile__media" onClick={() => onView(photo)} disabled={!source} aria-label={`Ampliar foto ${index + 1}${photo.caption ? `: ${photo.caption}` : ""}`}>
      {source ? <img src={source} loading="lazy" alt={photo.caption || `Foto ${index + 1} da empresa`} /> : <span className="business-photo-tile__fallback"><Images aria-hidden="true" /></span>}
      {photo.is_featured ? <span className="business-photo-tile__badge"><Check aria-hidden="true" /> Capa</span> : null}
      {photo.caption ? <span className="business-photo-tile__caption">{photo.caption}</span> : null}
      <span className="business-photo-tile__position">{index + 1}</span>
      </button>
      <div className="business-photo-tile__actions">
        <DropdownMenu>
          <DropdownMenuTrigger asChild><button type="button" disabled={busy} aria-label={`Organizar foto ${index + 1}`}><MoreHorizontal aria-hidden="true" /><span>Organizar</span></button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="business-photo-menu">
            <DropdownMenuItem disabled={busy || photo.is_featured} onSelect={() => onFeature(photo.id)}><Star aria-hidden="true" />{photo.is_featured ? "Esta é a capa" : "Usar como capa"}</DropdownMenuItem>
            <DropdownMenuItem disabled={busy || index === 0} onSelect={() => onMove(index, -1)}><ArrowLeft aria-hidden="true" />Mover para antes</DropdownMenuItem>
            <DropdownMenuItem disabled={busy || index === total - 1} onSelect={() => onMove(index, 1)}><ArrowRight aria-hidden="true" />Mover para depois</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button type="button" disabled={busy} onClick={(event) => onRemove(photo.id, event.currentTarget)} aria-label={`Remover foto ${index + 1}`} title="Remover foto"><Trash2 aria-hidden="true" /></button>
      </div>
    </article>
  );
}
