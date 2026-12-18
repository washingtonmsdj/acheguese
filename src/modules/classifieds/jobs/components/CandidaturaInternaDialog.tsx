/**
 * Diálogo de candidatura interna (onda 289B, D4 da 275): coleta mensagem,
 * link do currículo e consentimento explícito antes do insert. Erro de
 * validação ou de envio mantém o diálogo aberto com a mensagem — sucesso
 * só é sinalizado pelo chamador depois que onSubmit resolve.
 */
import { useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  validateCandidaturaInternaForm,
  VAGA_MENSAGEM_MAX_LENGTH,
  type CandidaturaInternaPayload,
} from "./candidaturaInternaForm";

interface CandidaturaInternaDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vagaTitulo: string;
  empresaNome: string;
  isSubmitting: boolean;
  onSubmit: (payload: CandidaturaInternaPayload) => Promise<void>;
}

export function CandidaturaInternaDialog({
  open,
  onOpenChange,
  vagaTitulo,
  empresaNome,
  isSubmitting,
  onSubmit,
}: CandidaturaInternaDialogProps) {
  const [mensagem, setMensagem] = useState("");
  const [curriculoUrl, setCurriculoUrl] = useState("");
  const [consentimento, setConsentimento] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const handleSubmit = async () => {
    const result = validateCandidaturaInternaForm({
      mensagem,
      curriculoUrl,
      consentimento,
    });
    if (result.ok === false) {
      setErro(result.erro);
      return;
    }
    setErro(null);
    try {
      await onSubmit(result.payload);
      onOpenChange(false);
    } catch (error) {
      setErro(
        error instanceof Error
          ? error.message
          : "Não foi possível enviar a candidatura.",
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Candidatar-se a {vagaTitulo}</DialogTitle>
          <DialogDescription>
            Envie sua candidatura para {empresaNome} pela plataforma. Mensagem
            e currículo são opcionais.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="candidatura-mensagem">Mensagem (opcional)</Label>
            <Textarea
              id="candidatura-mensagem"
              value={mensagem}
              maxLength={VAGA_MENSAGEM_MAX_LENGTH}
              onChange={(event) => setMensagem(event.target.value)}
              placeholder="Conte por que você combina com esta vaga"
            />
            <p className="text-xs text-muted-foreground">
              {mensagem.trim().length}/{VAGA_MENSAGEM_MAX_LENGTH}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="candidatura-curriculo">
              Link do currículo (opcional)
            </Label>
            <Input
              id="candidatura-curriculo"
              type="url"
              inputMode="url"
              value={curriculoUrl}
              onChange={(event) => setCurriculoUrl(event.target.value)}
              placeholder="https://…"
            />
          </div>

          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              checked={consentimento}
              onCheckedChange={(checked) => setConsentimento(checked === true)}
              aria-label="Consentimento de compartilhamento"
            />
            <span>
              Autorizo o compartilhamento do meu perfil, mensagem e currículo
              com {empresaNome} para esta candidatura.
            </span>
          </label>

          {erro && (
            <p role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            Cancelar
          </Button>
          <Button onClick={() => void handleSubmit()} disabled={isSubmitting}>
            {isSubmitting ? "Enviando…" : "Enviar candidatura"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
