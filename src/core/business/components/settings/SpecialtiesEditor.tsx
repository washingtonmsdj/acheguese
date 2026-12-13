/**
 * SpecialtiesEditor
 * 
 * Editor de especialidades da empresa usando sistema de tags.
 * Usa SSOT de @/core/business/constants
 */

import { useState } from "react";
import { Award, Lightbulb, Plus, X, Sparkles } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Badge } from "@/shared/components/ui/badge";
import { cn } from "@/shared/utils/cn";
import { toast } from "sonner";
import {
  getSpecialtySuggestions,
  hasSpecialty,
  normalizeSpecialties,
} from "@/core/business/constants";

interface SpecialtiesEditorProps {
  specialties: string[];
  onChange: (specialties: string[]) => void;
  maxTags?: number;
  suggestions?: string[];
  category?: string;
  className?: string;
}

export function SpecialtiesEditor({
  specialties,
  onChange,
  maxTags = 10,
  suggestions,
  category,
  className,
}: SpecialtiesEditorProps) {
  const [newSpecialty, setNewSpecialty] = useState("");
  const [showInput, setShowInput] = useState(false);

  // A lista gravada pode trazer duplicadas por caixa/espacos/acentos e
  // entradas vazias: exibicao, limite, duplicidade e o filtro de
  // sugestoes usam a lista normalizada do SSOT (onda33), senao a sugestao
  // ja adicionada continua oferecida e a duplicada/vazia conta no limite.
  const normalizedSpecialties = normalizeSpecialties(specialties);

  // Usar sugestões customizadas ou baseadas na categoria (SSOT)
  const availableSuggestions = suggestions || 
    (category ? getSpecialtySuggestions(category) : []);

  // Filtrar sugestões que já foram adicionadas
  const filteredSuggestions = availableSuggestions.filter(
    (s) => !hasSpecialty(normalizedSpecialties, s)
  );

  const handleAdd = (specialty: string) => {
    const trimmed = specialty.trim();

    if (!trimmed) {
      toast.error("Digite uma especialidade");
      return;
    }

    if (hasSpecialty(normalizedSpecialties, trimmed)) {
      toast.error("Esta especialidade já foi adicionada");
      return;
    }

    if (normalizedSpecialties.length >= maxTags) {
      toast.error(`Máximo de ${maxTags} especialidades`);
      return;
    }

    onChange([...normalizedSpecialties, trimmed]);
    setNewSpecialty("");
    setShowInput(false);
    toast.success("Especialidade adicionada");
  };

  const handleRemove = (specialty: string) => {
    onChange(normalizedSpecialties.filter((s) => s !== specialty));
    toast.success("Especialidade removida");
  };

  const handleSuggestionClick = (suggestion: string) => {
    handleAdd(suggestion);
  };

  return (
    <div className={cn("space-y-4", className)}>
      {/* Header */}
      <div>
        <h3 className="text-sm font-semibold text-territory-ink flex items-center gap-2">
          <Award className="h-4 w-4 text-territory-brand" />
          Especialidades
        </h3>
        <p className="text-xs text-territory-muted mt-0.5">
          Adicione até {maxTags} especialidades que destacam sua empresa
        </p>
      </div>

      {/* Current specialties */}
      {normalizedSpecialties.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-territory-muted uppercase tracking-wider">
            Suas Especialidades ({normalizedSpecialties.length}/{maxTags})
          </p>
          <div className="flex flex-wrap gap-2">
            {normalizedSpecialties.map((specialty) => (
              <Badge
                key={specialty}
                variant="secondary"
                className="pl-3 pr-2 py-2 text-sm gap-2"
              >
                <span>{specialty}</span>
                <button
                  type="button"
                  onClick={() => handleRemove(specialty)}
                  className="hover:text-destructive transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* Add new specialty */}
      {normalizedSpecialties.length < maxTags && (
        <div className="space-y-3">
          {showInput ? (
            <div className="flex gap-2">
              <Input
                value={newSpecialty}
                onChange={(e) => setNewSpecialty(e.target.value)}
                placeholder="Ex: Moqueca de Camarão, Acarajé..."
                className="flex-1"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAdd(newSpecialty);
                  }
                }}
                autoFocus
              />
              <Button onClick={() => handleAdd(newSpecialty)} size="sm">
                Adicionar
              </Button>
              <Button
                onClick={() => {
                  setShowInput(false);
                  setNewSpecialty("");
                }}
                size="sm"
                variant="ghost"
              >
                Cancelar
              </Button>
            </div>
          ) : (
            <Button
              onClick={() => setShowInput(true)}
              variant="outline"
              size="sm"
              className="w-full gap-2"
            >
              <Plus className="h-4 w-4" />
              Adicionar Especialidade
            </Button>
          )}
        </div>
      )}

      {/* Suggestions */}
      {filteredSuggestions.length > 0 && normalizedSpecialties.length < maxTags && (
        <div className="space-y-2 pt-3 border-t border-territory-border">
          <p className="text-xs font-semibold text-territory-muted uppercase tracking-wider flex items-center gap-1.5">
            <Sparkles className="h-3 w-3" />
            Sugestões
          </p>
          <div className="flex flex-wrap gap-2">
            {filteredSuggestions.slice(0, 8).map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => handleSuggestionClick(suggestion)}
                className="inline-flex items-center gap-1.5 bg-territory-brand/5 hover:bg-territory-brand/10 text-territory-brand border border-territory-brand/20 hover:border-territory-brand/40 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors"
              >
                <Plus className="h-3 w-3" />
                {suggestion}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Help text */}
      {normalizedSpecialties.length === 0 && (
        <div className="bg-territory-raised rounded-lg p-3 text-xs text-territory-muted">
          <p className="mb-1 flex items-center gap-1.5 font-medium text-territory-ink">
            <Lightbulb className="h-3.5 w-3.5" />
            Dica:
          </p>
          <p>
            Especialidades ajudam clientes a encontrar sua empresa. 
            Adicione pratos, serviços ou produtos que você oferece.
          </p>
        </div>
      )}

      {/* Limit warning */}
      {normalizedSpecialties.length >= maxTags && (
        <div className="bg-warning/10 border border-warning/20 rounded-lg p-3 text-xs text-territory-ink">
          <p className="font-medium">
            Limite atingido: {maxTags} especialidades
          </p>
          <p className="mt-1 text-territory-muted">
            Remova uma especialidade para adicionar outra
          </p>
        </div>
      )}
    </div>
  );
}
