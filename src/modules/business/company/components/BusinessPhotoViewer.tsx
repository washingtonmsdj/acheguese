import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";

interface BusinessPhotoViewerProps {
  businessName: string;
  photos: readonly string[];
  index: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onIndexChange: (index: number) => void;
}

const arrowClass =
  "absolute top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-territory-surface/90 text-territory-ink shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-focus";

/** Fotos em tela cheia: setas do teclado, botões, miniaturas ou deslize. */
export function BusinessPhotoViewer({
  businessName,
  photos,
  index,
  open,
  onOpenChange,
  onIndexChange,
}: BusinessPhotoViewerProps) {
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const move = (direction: -1 | 1) => {
    if (photos.length < 2) return;
    onIndexChange((index + direction + photos.length) % photos.length);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="business-photo-dialog"
        className="community-scope w-[min(96vw,1100px)] max-w-none max-h-[96dvh] gap-3 border-0 bg-territory-surface p-3 font-sans sm:p-5"
        onKeyDown={(event) => {
          if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
          event.preventDefault();
          move(event.key === "ArrowRight" ? 1 : -1);
        }}
      >
        <DialogTitle className="pr-12 text-base font-medium">
          Fotos de {businessName}
        </DialogTitle>
        <DialogDescription className="sr-only">
          Use as setas do teclado, os botões ou deslize no celular para navegar.
        </DialogDescription>
        <div className="relative flex min-h-0 items-center justify-center">
          <img
            src={photos[index] ?? photos[0]}
            alt={`${businessName}, foto ${index + 1} de ${photos.length}`}
            className="block h-auto max-h-[calc(96dvh-13rem)] max-w-full touch-pan-y rounded-xl object-contain"
            onTouchStart={(event) => {
              const touch = event.changedTouches[0];
              touchStart.current = touch
                ? { x: touch.clientX, y: touch.clientY }
                : null;
            }}
            onTouchEnd={(event) => {
              const start = touchStart.current;
              touchStart.current = null;
              const end = event.changedTouches[0];
              if (!start || !end) return;
              const deltaX = end.clientX - start.x;
              const deltaY = end.clientY - start.y;
              if (Math.abs(deltaX) < 45 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
              move(deltaX < 0 ? 1 : -1);
            }}
            onTouchCancel={() => {
              touchStart.current = null;
            }}
          />
          {photos.length > 1 ? (
            <>
              <button
                type="button"
                aria-label="Foto anterior"
                data-testid="business-photo-previous"
                onClick={() => move(-1)}
                className={`${arrowClass} left-1`}
              >
                <ChevronLeft aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Próxima foto"
                data-testid="business-photo-next"
                onClick={() => move(1)}
                className={`${arrowClass} right-1`}
              >
                <ChevronRight aria-hidden="true" />
              </button>
            </>
          ) : null}
        </div>
        <p
          className="text-center text-sm font-medium text-territory-ink"
          aria-live="polite"
          data-testid="business-photo-counter"
        >
          {index + 1} / {photos.length}
        </p>
        {photos.length > 1 ? (
          <div
            className="flex max-w-full gap-2 overflow-x-auto pb-1"
            role="group"
            aria-label="Miniaturas das fotos"
          >
            {photos.map((photo, thumb) => (
              <button
                key={`${thumb}-${photo}`}
                type="button"
                aria-label={`Ver foto ${thumb + 1}`}
                aria-pressed={index === thumb}
                onClick={() => onIndexChange(thumb)}
                className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 border-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-territory-focus aria-pressed:border-territory-brand"
              >
                <img src={photo} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
