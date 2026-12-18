/**
 * AdminTerritoryContent
 *
 * Conteúdo editorial territorial administrado por broker autenticado.
 * Identidade territorial vem do grupo canônico; o browser edita apenas conteúdo.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { territorialGroupService } from "@/core/territorial";
import { useTerritoryAIContentAdmin } from "@/core/territorial/hooks/useTerritoryAIContentAdmin";
import {
  mergeTerritoryContentUpdate,
  type TerritoryEvent,
  type TerritoryEventCategory,
} from "@/core/territorial/services/TerritorialAIService";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { toast } from "sonner";
import {
  BookOpen,
  Building2,
  Calendar,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";

export type PtBrNumberParse =
  | { ok: true; value: number | undefined }
  | { ok: false };

/**
 * Parser numérico pt-BR honesto: nunca descarta silenciosamente um valor
 * digitado. Aceita "1,5" (decimal), "10.000"/"1.234.567,89" (milhar com
 * ponto) e "2.5" (ponto decimal quando não é agrupamento de milhar).
 * Qualquer outro formato é erro explícito — quem chama não salva.
 * Vazio é ausência legítima (`value: undefined`).
 */
// Validação manual (sem regex de agrupamento): o gate lint:security
// roda com --no-inline-config e reprova regex com quantificador
// aninhado (security/detect-unsafe-regex), sem aceitar disable pontual.
function isAsciiDigits(value: string): boolean {
  if (value === "") return false;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 48 || code > 57) return false;
  }
  return true;
}

/** Inteiro agrupado por milhar: 1-3 dígitos + grupos ".NNN" (ex.: "1.234.567"). */
function isThousandsGroupedInteger(
  value: string,
  requireGroup: boolean,
): boolean {
  const groups = value.split(".");
  if (requireGroup && groups.length < 2) return false;
  const [first, ...rest] = groups;
  if (first.length < 1 || first.length > 3 || !isAsciiDigits(first)) {
    return false;
  }
  return rest.every((group) => group.length === 3 && isAsciiDigits(group));
}

export function parsePtBrNumber(raw: string): PtBrNumberParse {
  const value = raw.trim().replace(/[\s\u00a0]/g, "");
  if (!value) return { ok: true, value: undefined };

  let normalized: string | null = null;
  if (value.includes(",")) {
    // Decimal com vírgula; pontos, se houver, só como milhar válido.
    const parts = value.split(",");
    if (parts.length === 2) {
      const [integerPart, fractionPart] = parts;
      const integerOk =
        isAsciiDigits(integerPart) ||
        isThousandsGroupedInteger(integerPart, false);
      if (integerOk && isAsciiDigits(fractionPart)) {
        normalized = value.replace(/\./g, "").replace(",", ".");
      }
    }
  } else if (value.includes(".")) {
    if (isThousandsGroupedInteger(value, true)) {
      normalized = value.replace(/\./g, ""); // milhar: "10.000" -> 10000
    } else {
      const parts = value.split(".");
      if (
        parts.length === 2 &&
        isAsciiDigits(parts[0]) &&
        isAsciiDigits(parts[1])
      ) {
        normalized = value; // decimal: "2.5" -> 2.5
      }
    }
  } else if (isAsciiDigits(value)) {
    normalized = value;
  }

  if (normalized === null) return { ok: false };
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0
    ? { ok: true, value: parsed }
    : { ok: false };
}

export default function AdminTerritoryContent() {
  const [slug, setSlug] = useState("");

  const {
    content,
    isLoading,
    isSuccess: isReadProven,
    isError: isReadError,
    error: readError,
    isFetching: isReadFetching,
    refetch: refetchContent,
    generateWithAI,
    updateContent,
  } = useTerritoryAIContentAdmin(slug || null);

  const isReadBlocked = Boolean(slug) && !isReadProven;

  const {
    data: territoryGroups = [],
    isLoading: isGroupsLoading,
    isError: isGroupsError,
    error: groupsError,
    refetch: refetchGroups,
  } = useQuery({
    queryKey: ["admin", "territory-content", "active-groups"],
    queryFn: () => territorialGroupService.listAllGroups(),
    staleTime: 5 * 60 * 1000,
  });

  const [description, setDescription] = useState("");
  const [history, setHistory] = useState("");
  const [economy, setEconomy] = useState("");
  const [population, setPopulation] = useState("");
  const [area, setArea] = useState("");
  const [characteristics, setCharacteristics] = useState("");
  const [events, setEvents] = useState<TerritoryEvent[]>([]);
  const [populationError, setPopulationError] = useState<string | null>(null);
  const [areaError, setAreaError] = useState<string | null>(null);
  const [isRegenerateConfirmOpen, setIsRegenerateConfirmOpen] =
    useState(false);
  const [pendingSlug, setPendingSlug] = useState<string | null>(null);
  // Snapshot do último conteúdo provado sincronizado nos campos (dirty-guard).
  const [baseline, setBaseline] = useState<string | null>(null);
  const syncedKeyRef = useRef<string | null>(null);

  const currentSnapshot = JSON.stringify({
    description,
    history,
    economy,
    population,
    area,
    characteristics,
    events,
  });
  const isDirty = baseline !== null && currentSnapshot !== baseline;

  const sortedGroups = useMemo(
    () =>
      [...territoryGroups].sort((a, b) =>
        a.name.localeCompare(b.name, "pt-BR"),
      ),
    [territoryGroups],
  );

  const selectedGroup = useMemo(
    () => sortedGroups.find((group) => group.slug === slug) ?? null,
    [sortedGroups, slug],
  );

  const selectedMembers = useMemo(
    () =>
      selectedGroup?.members
        .map((member) => member.name)
        .filter(Boolean) ?? [],
    [selectedGroup],
  );

  useEffect(() => {
    if (slug || sortedGroups.length === 0) return;
    setSlug(sortedGroups[0].slug);
  }, [slug, sortedGroups]);

  useEffect(() => {
    // Erro ou leitura ainda não provada: NUNCA zera nem sobrescreve os
    // campos. `content === null` com sucesso = inexistente provado.
    if (!slug || !isReadProven) return;

    // Chave pelo conteúdo provado inteiro: refetch idêntico não sobrescreve
    // edição em andamento; conteúdo novo (salvar/regenerar) ressincroniza.
    const syncKey = `${slug}:${JSON.stringify(content)}`;
    if (syncedKeyRef.current === syncKey) return;
    syncedKeyRef.current = syncKey;

    const next = {
      description: content?.description ?? "",
      history: content?.history ?? "",
      economy: content?.demographics.economy ?? "",
      population:
        content?.demographics.estimated_population === undefined
          ? ""
          : String(content.demographics.estimated_population),
      area:
        content?.demographics.area_km2 === undefined
          ? ""
          : String(content.demographics.area_km2),
      characteristics: (
        content?.demographics.main_characteristics ?? []
      ).join(", "),
      events: content?.events ?? [],
    };

    setDescription(next.description);
    setHistory(next.history);
    setEconomy(next.economy);
    setPopulation(next.population);
    setArea(next.area);
    setCharacteristics(next.characteristics);
    setEvents(next.events);
    setPopulationError(null);
    setAreaError(null);
    setBaseline(JSON.stringify(next));
  }, [content, isReadProven, slug]);

  const handleSave = async () => {
    if (!selectedGroup) {
      toast.error("Selecione um território antes de salvar.");
      return;
    }
    if (isReadBlocked) {
      toast.error(
        "Conteúdo ainda não foi lido com sucesso; salvar está bloqueado.",
      );
      return;
    }

    const parsedPopulation = parsePtBrNumber(population);
    const parsedArea = parsePtBrNumber(area);
    const nextPopulationError = !parsedPopulation.ok
      ? "População inválida. Use apenas números, ex.: 45.000."
      : parsedPopulation.value !== undefined &&
          !Number.isInteger(parsedPopulation.value)
        ? "População deve ser um número inteiro, ex.: 45.000."
        : null;
    const nextAreaError = !parsedArea.ok
      ? "Área inválida. Use o formato pt-BR, ex.: 2,5."
      : null;
    setPopulationError(nextPopulationError);
    setAreaError(nextAreaError);
    if (nextPopulationError || nextAreaError) {
      toast.error("Corrija os campos numéricos antes de salvar.");
      return;
    }

    if (content !== null && content !== undefined && content.territory_slug !== slug) {
      toast.error(
        "Conteúdo atual não carregado. Recarregue antes de salvar para não apagar os dados existentes.",
      );
      return;
    }

    try {
      await updateContent.mutateAsync(
        mergeTerritoryContentUpdate(content, {
          description,
          history,
          demographics: {
            estimated_population: parsedPopulation.ok
              ? parsedPopulation.value
              : undefined,
            area_km2: parsedArea.ok ? parsedArea.value : undefined,
            economy: economy.trim() || undefined,
            main_characteristics: characteristics
              .split(",")
              .map((value) => value.trim())
              .filter(Boolean),
          },
          events,
        }),
      );
      setBaseline(currentSnapshot);
      toast.success("Conteúdo salvo com sucesso.");
    } catch (error: unknown) {
      toast.error(getFriendlyErrorMessage(error, "Erro ao salvar"));
    }
  };

  const handleRegenerate = async () => {
    if (isReadError) {
      toast.error(
        "Conteúdo atual não carregado. Recarregue antes de regenerar para não sobrescrever os dados existentes.",
      );
      return;
    }
    if (!selectedGroup) {
      toast.error("Selecione um território antes de regenerar.");
      return;
    }
    if (isReadBlocked) {
      toast.error(
        "Conteúdo ainda não foi lido com sucesso; regenerar está bloqueado.",
      );
      return;
    }

    try {
      await generateWithAI.mutateAsync();
      toast.success("Conteúdo regenerado com IA.");
    } catch (error: unknown) {
      toast.error(
        getFriendlyErrorMessage(error, "Erro ao gerar conteúdo"),
      );
    }
  };

  const handleTerritoryChange = (nextSlug: string) => {
    if (nextSlug === slug) return;
    if (isDirty) {
      // Dirty-guard: não descarta edição não salva sem confirmação.
      setPendingSlug(nextSlug);
      return;
    }
    setSlug(nextSlug);
  };

  const addEvent = () => {
    setEvents((current) => [
      ...current,
      {
        name: "",
        description: "",
        frequency: "",
        category: "cultura",
      },
    ]);
  };

  const removeEvent = (index: number) => {
    setEvents((current) => current.filter((_, itemIndex) => itemIndex !== index));
  };

  const updateEvent = <K extends keyof TerritoryEvent>(
    index: number,
    field: K,
    value: TerritoryEvent[K],
  ) => {
    setEvents((current) =>
      current.map((event, itemIndex) =>
        itemIndex === index ? { ...event, [field]: value } : event,
      ),
    );
  };

  if (isLoading || isGroupsLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isGroupsError) {
    return (
      <div className="max-w-3xl mx-auto p-6 space-y-4">
        <h1 className="text-xl font-bold text-foreground">
          Conteúdo do Território
        </h1>
        <div className="bg-card border border-border rounded-xl p-6 space-y-3 text-center">
          <p className="text-sm text-muted-foreground">
            {getFriendlyErrorMessage(
              groupsError,
              "Erro ao carregar o conteúdo do território. A edição foi bloqueada para não apagar os dados atuais.",
            )}
          </p>
          <Button
            variant="outline"
            onClick={() =>
              void refetchGroups()
            }
          >
            Tentar novamente
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-foreground">
            Conteúdo do Território
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Conteúdo editorial da landing territorial, com geração e edição
            administradas no backend. Campo em branco preserva o valor atual.
          </p>
        </div>

        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => setIsRegenerateConfirmOpen(true)}
            disabled={
              !selectedGroup || isReadBlocked || generateWithAI.isPending
            }
            className="gap-2"
          >
            {generateWithAI.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            Regenerar com IA
          </Button>

          <Button
            onClick={handleSave}
            disabled={
              !selectedGroup || isReadBlocked || updateContent.isPending
            }
            className="gap-2"
          >
            {updateContent.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Salvar
          </Button>
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Building2 className="h-4 w-4 text-muted-foreground" />
          Território
        </h2>

        <div>
          <label className="text-xs text-muted-foreground mb-1 block">
            Grupo territorial ativo
          </label>
          <select
            value={slug}
            onChange={(event) => handleTerritoryChange(event.target.value)}
            className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
          >
            <option value="">Selecione um grupo territorial</option>
            {sortedGroups.map((group) => (
              <option key={group.id} value={group.slug}>
                {group.name}
              </option>
            ))}
          </select>
        </div>

        {selectedGroup && (
          <div className="rounded-lg border border-border bg-muted/20 p-3">
            <p className="text-sm font-medium">{selectedGroup.name}</p>
            <p className="text-[11px] text-muted-foreground">
              /{selectedGroup.slug}
            </p>
            <p className="text-[11px] text-muted-foreground mt-2">
              {selectedMembers.length > 0
                ? `${selectedMembers.length} bairros vinculados: ${selectedMembers.join(", ")}`
                : "Nenhum bairro vinculado ao grupo selecionado."}
            </p>
          </div>
        )}

        {content?.ai_generated_at && (
          <p className="text-[10px] text-muted-foreground">
            Última geração IA:{" "}
            {new Date(content.ai_generated_at).toLocaleString("pt-BR")}
            {content.is_manual_override && " · Editado manualmente"}
          </p>
        )}
      </div>

      {isReadError && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 space-y-2"
        >
          <p className="text-sm font-semibold text-destructive">
            Não foi possível ler o conteúdo deste território.
          </p>
          <p className="text-xs text-muted-foreground">
            {getFriendlyErrorMessage(
              readError,
              "A leitura falhou; o conteúdo exibido pode estar incompleto ou desatualizado.",
            )}{" "}
            Salvar e regenerar estão bloqueados até a leitura ser refeita com
            sucesso — nada foi apagado.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refetchContent()}
            disabled={isReadFetching}
            className="gap-2"
          >
            {isReadFetching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Tentar novamente
          </Button>
        </div>
      )}

      {slug && !isReadProven && !isReadError && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Lendo o conteúdo do território selecionado…
        </p>
      )}

      <fieldset
        disabled={isReadBlocked}
        className="space-y-8 border-0 p-0 m-0 min-w-0"
      >
      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-teal-500" />
          Descrição
        </h2>
        <Textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={5}
          placeholder="Descrição do território..."
          className="text-sm"
        />
      </div>

      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-amber-500" />
          História
        </h2>
        <Textarea
          value={history}
          onChange={(event) => setHistory(event.target.value)}
          rows={4}
          placeholder="História do território..."
          className="text-sm"
        />
      </div>

      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Users className="h-4 w-4 text-blue-500" />
          Dados demográficos
        </h2>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">
              População estimada
            </label>
            <Input
              type="text"
              inputMode="numeric"
              value={population}
              onChange={(event) => {
                setPopulation(event.target.value);
                setPopulationError(null);
              }}
              placeholder="ex: 45.000"
              aria-invalid={Boolean(populationError)}
            />
            {populationError && (
              <p role="alert" className="text-xs text-destructive mt-1">
                {populationError}
              </p>
            )}
          </div>

          <div>
            <label className="text-xs text-muted-foreground mb-1 block">
              Área (km²)
            </label>
            <Input
              type="text"
              inputMode="decimal"
              value={area}
              onChange={(event) => {
                setArea(event.target.value);
                setAreaError(null);
              }}
              placeholder="ex: 2,5"
              aria-invalid={Boolean(areaError)}
            />
            {areaError && (
              <p role="alert" className="text-xs text-destructive mt-1">
                {areaError}
              </p>
            )}
          </div>
        </div>

        <div>
          <label className="text-xs text-muted-foreground mb-1 block">
            Economia local
          </label>
          <Textarea
            value={economy}
            onChange={(event) => setEconomy(event.target.value)}
            rows={2}
            placeholder="Descrição da economia local..."
            className="text-sm"
          />
        </div>

        <div>
          <label className="text-xs text-muted-foreground mb-1 block">
            Características (separadas por vírgula)
          </label>
          <Input
            value={characteristics}
            onChange={(event) => setCharacteristics(event.target.value)}
            placeholder="Diversidade cultural, Comércio ativo, ..."
          />
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Calendar className="h-4 w-4 text-violet-500" />
            Eventos e cultura ({events.length})
          </h2>
          <Button
            variant="outline"
            size="sm"
            onClick={addEvent}
            className="gap-1"
          >
            <Plus className="h-3 w-3" /> Adicionar
          </Button>
        </div>

        <div className="space-y-3">
          {events.map((event, index) => (
            <div
              key={index}
              className="bg-muted/30 border border-border rounded-lg p-3 space-y-2"
            >
              <div className="flex items-center gap-2">
                <Input
                  value={event.name}
                  onChange={(inputEvent) =>
                    updateEvent(index, "name", inputEvent.target.value)
                  }
                  placeholder="Nome do evento"
                  className="text-sm flex-1"
                />

                <select
                  value={event.category}
                  onChange={(inputEvent) =>
                    updateEvent(
                      index,
                      "category",
                      inputEvent.target.value as TerritoryEventCategory,
                    )
                  }
                  className="text-xs border border-border rounded-md px-2 py-1.5 bg-background"
                >
                  <option value="cultura">Cultura</option>
                  <option value="esporte">Esporte</option>
                  <option value="religioso">Religioso</option>
                  <option value="comunitário">Comunitário</option>
                </select>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => removeEvent(index)}
                >
                  <Trash2 className="h-3.5 w-3.5 text-destructive" />
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={event.description}
                  onChange={(inputEvent) =>
                    updateEvent(index, "description", inputEvent.target.value)
                  }
                  placeholder="Descrição breve"
                  className="text-xs"
                />
                <Input
                  value={event.frequency}
                  onChange={(inputEvent) =>
                    updateEvent(index, "frequency", inputEvent.target.value)
                  }
                  placeholder="Frequência (anual, mensal...)"
                  className="text-xs"
                />
              </div>
            </div>
          ))}

          {events.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-4">
              Nenhum evento cadastrado. Adicione manualmente ou regenere com IA.
            </p>
          )}
        </div>
      </div>
      </fieldset>

      <AlertDialog
        open={isRegenerateConfirmOpen}
        onOpenChange={setIsRegenerateConfirmOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Regenerar conteúdo com IA?</AlertDialogTitle>
            <AlertDialogDescription>
              Isso substitui o conteúdo atual de{" "}
              {selectedGroup?.name ?? "este território"} por um novo texto
              gerado por IA, incluindo edições manuais já salvas.
              {isDirty &&
                " Você também tem alterações não salvas, que serão perdidas."}{" "}
              Essa ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setIsRegenerateConfirmOpen(false);
                void handleRegenerate();
              }}
            >
              Regenerar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={pendingSlug !== null}
        onOpenChange={(open) => {
          if (!open) setPendingSlug(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Descartar alterações não salvas?</AlertDialogTitle>
            <AlertDialogDescription>
              Você editou o conteúdo de{" "}
              {selectedGroup?.name ?? "este território"} e ainda não salvou.
              Trocar de território agora descarta essas alterações.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuar editando</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingSlug !== null) setSlug(pendingSlug);
                setPendingSlug(null);
              }}
            >
              Descartar e trocar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
