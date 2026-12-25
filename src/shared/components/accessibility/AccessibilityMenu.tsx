import React, { useEffect, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { Accessibility, Type, Contrast, Eye } from "lucide-react";
import {
  applyAccessibilityPreferences,
  persistAccessibilityFontSize,
  persistAccessibilityHighContrast,
  readAccessibilityPreferences,
  subscribeAccessibilityPreferences,
  type AccessibilityFontSize,
  type AccessibilityPreferences,
} from "@/shared/accessibility/preferences";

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

  const { isHighContrast, fontSize } = preferences;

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
          ? "Tamanho extra grande"
          : "Tamanho normal";
    applyAndAnnounce(next, `Fonte alterada para ${sizeLabel}`);
  };

  const handleMenuToggle = (open: boolean) => {
    setIsOpen(open);
    if (open) {
      announce("Menu de acessibilidade aberto");
    }
  };

  return (
    <div data-accessibility-fab className="community-scope fixed bottom-[calc(env(safe-area-inset-bottom)+5.75rem)] left-4 z-40 md:bottom-4">
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        <span key={announcement.count}>{announcement.message}</span>
      </div>
      <DropdownMenu open={isOpen} onOpenChange={handleMenuToggle}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="h-11 w-11 gap-2 rounded-full border-border bg-background p-0 font-medium text-foreground shadow-md sm:w-auto sm:px-4"
            aria-label="Menu de acessibilidade"
            aria-expanded={isOpen}
            aria-haspopup="menu"
          >
            <Accessibility className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Acessibilidade</span>
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align="start"
          side="top"
          className="community-scope w-64 rounded-2xl"
          role="menu"
          aria-label="Opções de acessibilidade"
        >
          <DropdownMenuLabel>
            <span className="flex items-center gap-2">
              <Eye className="h-4 w-4" aria-hidden="true" />
              Opções Visuais
            </span>
          </DropdownMenuLabel>

          <DropdownMenuSeparator />

          <DropdownMenuItem
            onClick={toggleHighContrast}
            className="flex items-center gap-2 cursor-pointer"
            role="menuitem"
            aria-pressed={isHighContrast}
          >
            <Contrast className="h-4 w-4" aria-hidden="true" />
            <span>
              {isHighContrast ? "Desativar" : "Ativar"} Alto Contraste
            </span>
            {isHighContrast && (
              <span className="ml-auto text-xs bg-primary text-primary-foreground px-1 rounded">
                Ativo
              </span>
            )}
          </DropdownMenuItem>

          <DropdownMenuLabel className="mt-2">
            <span className="flex items-center gap-2">
              <Type className="h-4 w-4" aria-hidden="true" />
              Tamanho da Fonte
            </span>
          </DropdownMenuLabel>

          <DropdownMenuSeparator />

          <DropdownMenuItem
            onClick={() => setFontSize("normal")}
            className="flex items-center gap-2 cursor-pointer"
            role="menuitem"
            aria-pressed={fontSize === "normal"}
          >
            <span className="text-sm">Normal</span>
            {fontSize === "normal" && (
              <span className="ml-auto text-xs bg-primary text-primary-foreground px-1 rounded">
                Ativo
              </span>
            )}
          </DropdownMenuItem>

          <DropdownMenuItem
            onClick={() => setFontSize("large")}
            className="flex items-center gap-2 cursor-pointer"
            role="menuitem"
            aria-pressed={fontSize === "large"}
          >
            <span className="text-base">Grande</span>
            {fontSize === "large" && (
              <span className="ml-auto text-xs bg-primary text-primary-foreground px-1 rounded">
                Ativo
              </span>
            )}
          </DropdownMenuItem>

          <DropdownMenuItem
            onClick={() => setFontSize("extra-large")}
            className="flex items-center gap-2 cursor-pointer"
            role="menuitem"
            aria-pressed={fontSize === "extra-large"}
          >
            <span className="text-lg">Extra Grande</span>
            {fontSize === "extra-large" && (
              <span className="ml-auto text-xs bg-primary text-primary-foreground px-1 rounded">
                Ativo
              </span>
            )}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
