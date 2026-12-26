import { useEffect, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Accessibility, X } from "lucide-react";
import { Switch } from "@/shared/components/ui/switch";
import { cn } from "@/shared/utils/cn";
import { subscribeAccessibilityMenuOpen } from "@/shared/accessibility/accessibilityMenuBus";
import {
  applyAccessibilityPreferences,
  persistAccessibilityFontSize,
  persistAccessibilityHighContrast,
  readAccessibilityPreferences,
  subscribeAccessibilityPreferences,
  type AccessibilityFontSize,
  type AccessibilityPreferences,
} from "@/shared/accessibility/preferences";

const FONT_SIZES: ReadonlyArray<{
  value: AccessibilityFontSize;
  label: string;
  sample: string;
}> = [
  { value: "normal", label: "Normal", sample: "text-base" },
  { value: "large", label: "Grande", sample: "text-xl" },
  { value: "extra-large", label: "Maior", sample: "text-2xl" },
];

/**
 * Menu autossuficiente sobre o SSOT de preferencias, sem
 * AccessibilityProvider: o shell publico nao monta o provider (bundle
 * enxuto) e o GlobalOverlays e montado pelos dois shells — depender do
 * contexto derrubaria o visitante publico no ErrorBoundary. A sincronia
 * (outra aba e mesma aba) vem de subscribeAccessibilityPreferences, a
 * mesma fonte que provider e shell publico ja escutam.
 */
export function AccessibilityMenu() {
  const [preferences, setPreferences] = useState<AccessibilityPreferences>(
    readAccessibilityPreferences,
  );
  const [isOpen, setIsOpen] = useState(false);
  const [announcement, setAnnouncement] = useState({ message: "", count: 0 });

  const openerRef = useRef<HTMLElement | null>(null);

  const { isHighContrast, fontSize } = preferences;

  useEffect(
    () =>
      subscribeAccessibilityMenuOpen((opener) => {
        openerRef.current = opener;
        setIsOpen(true);
      }),
    [],
  );

  useEffect(
    () =>
      subscribeAccessibilityPreferences(() => {
        setPreferences(readAccessibilityPreferences());
      }),
    [],
  );

  const announce = (message: string) =>
    setAnnouncement((current) => ({
      message,
      count: current.count + 1,
    }));

  const applyAndAnnounce = (
    next: AccessibilityPreferences,
    message: string,
  ) => {
    setPreferences(next);
    applyAccessibilityPreferences(document.documentElement, next);
    announce(message);
  };

  const toggleHighContrast = () => {
    const next = { ...preferences, isHighContrast: !isHighContrast };
    persistAccessibilityHighContrast(next.isHighContrast);
    applyAndAnnounce(
      next,
      next.isHighContrast
        ? "Alto contraste ativado"
        : "Alto contraste desativado",
    );
  };

  const setFontSize = (size: AccessibilityFontSize) => {
    const next = { ...preferences, fontSize: size };
    persistAccessibilityFontSize(size);
    const sizeLabel =
      size === "large"
        ? "Tamanho grande"
        : size === "extra-large"
          ? "Tamanho maior"
          : "Tamanho normal";
    applyAndAnnounce(next, `Fonte alterada para ${sizeLabel}`);
  };

  return (
    <>
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        <span key={announcement.count}>{announcement.message}</span>
      </div>

      <DialogPrimitive.Root open={isOpen} onOpenChange={setIsOpen}>
        {/* Reserva: só aparece nas telas sem uma entrada própria (AccessibilityTrigger). */}
        <button
          type="button"
          data-accessibility-fab
          className="community-scope fixed bottom-[calc(env(safe-area-inset-bottom)+5.75rem)] left-4 z-40 inline-flex h-11 w-11 items-center justify-center gap-2 rounded-full border border-border bg-background text-sm font-medium text-foreground shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:px-4 md:bottom-4"
          aria-label="Acessibilidade"
          aria-haspopup="dialog"
          onClick={(event) => {
            openerRef.current = event.currentTarget;
            setIsOpen(true);
          }}
        >
          <Accessibility className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Acessibilidade</span>
        </button>

        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-territory-image-overlay/50" />
          <DialogPrimitive.Content
            className="community-scope fixed inset-x-0 bottom-0 z-[70] max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-background px-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] pt-4 text-foreground focus:outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[26rem] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:pb-6"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              openerRef.current?.focus();
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <DialogPrimitive.Title className="text-xl font-semibold">
                Acessibilidade
              </DialogPrimitive.Title>
              <DialogPrimitive.Close
                className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </DialogPrimitive.Close>
            </div>
            <DialogPrimitive.Description className="text-muted-foreground">
              Vale para este aparelho.
            </DialogPrimitive.Description>

            <p id="text-size-label" className="mt-5 font-medium">
              Tamanho do texto
            </p>
            <div
              role="group"
              aria-labelledby="text-size-label"
              className="mt-2 grid grid-cols-3 gap-2"
            >
              {FONT_SIZES.map(({ value, label, sample }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={fontSize === value}
                  onClick={() => setFontSize(value)}
                  className={cn(
                    "flex min-h-20 min-w-0 flex-col items-center justify-end gap-1 rounded-2xl border px-1 pb-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    fontSize === value
                      ? "border-primary bg-accent text-accent-foreground"
                      : "border-border hover:bg-muted",
                  )}
                >
                  <span className={cn("font-semibold leading-none", sample)} aria-hidden="true">
                    A
                  </span>
                  {label}
                </button>
              ))}
            </div>

            <label
              htmlFor="visual-contrast-switch"
              className="mt-4 flex min-h-14 cursor-pointer items-center justify-between gap-4 font-medium"
            >
              Alto contraste
              <Switch
                id="visual-contrast-switch"
                checked={isHighContrast}
                onCheckedChange={toggleHighContrast}
              />
            </label>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
