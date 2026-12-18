import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Switch } from "@/shared/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { PizzaAdminService } from "@/core/business/niches/pizzaria/PizzaAdminService";
import {
  parsePizzaIntegerInput,
  parsePizzaMoneyInput,
  parsePizzaOptionalIntegerInput,
} from "@/core/business/niches/pizzaria/pizzaAdminNumbers";
import { toast } from "sonner";
import { getRecordValue } from "@/shared/utils/recordLookup";
import type { PizzaCatalog, PizzaSize, PizzaFlavor, PizzaEdge, PizzaDough, PizzaPriceRuleType } from "../types";
import { formatBrl } from "../../../utils/currency";
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

interface Props {
  businessId: string;
  userId: string;
}

type DialogType = "size" | "flavor" | "edge" | "dough" | "config" | null;

interface ConfigFormData {
  default_price_rule: PizzaPriceRuleType;
  allow_half_half: boolean;
  allow_three_flavors: boolean;
  allow_four_flavors: boolean;
}

function EmptyState({ label }: { label: string }) {
  return <p className="text-sm text-muted-foreground">Nenhum registro em {label}.</p>;
}

export function PizzaAdminPanel({ businessId, userId }: Props) {
  const [catalog, setCatalog] = useState<PizzaCatalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogType, setDialogType] = useState<DialogType>(null);
  const [editingItem, setEditingItem] = useState<PizzaSize | PizzaFlavor | PizzaEdge | PizzaDough | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    name: "",
    description: "",
    base_price: "",
    max_flavors: "1",
    price: "",
    price_adjustment: "",
    is_available: true,
    is_vegetarian: false,
    is_vegan: false,
    is_spicy: false,
    ingredients: "",
    allergens: "",
    slices: "",
    diameter_cm: "",
    slug: "",
  });

  const [configForm, setConfigForm] = useState<ConfigFormData>({
    default_price_rule: "highest_price",
    allow_half_half: true,
    allow_three_flavors: true,
    allow_four_flavors: true,
  });

  // SSOT da carga: "ok" | "error" | "stale" (resposta de negócio anterior).
  // Erro só vira tela de erro sem catálogo conhecido; com catálogo, quem
  // chamou decide o aviso — refresh falho não derruba o painel.
  const catalogRef = useRef<PizzaCatalog | null>(null);
  const requestSeqRef = useRef(0);

  const loadCatalog = useCallback(async (): Promise<"ok" | "error" | "stale"> => {
    const seq = ++requestSeqRef.current;
    try {
      const data = await PizzaAdminService.getCatalog(businessId);
      if (seq !== requestSeqRef.current) return "stale";
      catalogRef.current = data;
      setCatalog(data);
      setError(null);
      return "ok";
    } catch (err) {
      if (seq !== requestSeqRef.current) return "stale";
      if (!catalogRef.current) {
        setError(getFriendlyErrorMessage(err, "Falha ao carregar Pizzaria."));
      }
      return "error";
    }
  }, [businessId]);

  useEffect(() => {
    // Troca de negócio: nada do anterior fica visível/editável nem o erro.
    catalogRef.current = null;
    setCatalog(null);
    setError(null);
    setDialogOpen(false);
    setDialogType(null);
    setEditingItem(null);
    void loadCatalog();
  }, [loadCatalog]);

  const openDialog = (type: DialogType, item?: PizzaSize | PizzaFlavor | PizzaEdge | PizzaDough) => {
    setDialogType(type);
    setEditingItem(item || null);
    if (item) {
      setFormData({
        name: item.name,
        description: "description" in item && item.description ? item.description : "",
        base_price: "base_price" in item ? String(item.base_price) : "",
        max_flavors: "max_flavors" in item ? String(item.max_flavors) : "",
        price: "price" in item ? String(item.price) : "",
        price_adjustment: "price_adjustment" in item ? String(item.price_adjustment) : "",
        is_available: "is_available" in item ? item.is_available : true,
        is_vegetarian: "is_vegetarian" in item ? item.is_vegetarian : false,
        is_vegan: "is_vegan" in item ? item.is_vegan : false,
        is_spicy: "is_spicy" in item ? item.is_spicy : false,
        ingredients: "ingredients" in item && item.ingredients ? item.ingredients.join(", ") : "",
        allergens: "allergens" in item && item.allergens ? item.allergens.join(", ") : "",
        slices: "slices" in item && item.slices ? String(item.slices) : "",
        diameter_cm: "diameter_cm" in item && item.diameter_cm ? String(item.diameter_cm) : "",
        slug: "slug" in item && item.slug ? item.slug : "",
      });
    } else {
      setFormData({
        name: "",
        description: "",
        base_price: "",
        max_flavors: "1",
        price: "",
        price_adjustment: "",
        is_available: true,
        is_vegetarian: false,
        is_vegan: false,
        is_spicy: false,
        ingredients: "",
        allergens: "",
        slices: "",
        diameter_cm: "",
        slug: "",
      });
    }
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setDialogType(null);
    setEditingItem(null);
  };

  const handleSubmit = async () => {
    // A configuração do nicho não tem nome: exigir formData.name aqui
    // bloqueava o Salvar com o nome residual (vazio) de outro diálogo.
    if (dialogType !== "config" && !formData.name.trim()) {
      toast.error("Nome é obrigatório");
      return;
    }

    // Preço vazio/inválido virava R$ 0 silencioso (Number("") || 0) e o
    // item nascia grátis; negativo só era barrado pelo CHECK do banco com
    // erro cru. Zero explícito continua permitido (incluso/promoção).
    const priceField =
      dialogType === "size" || dialogType === "flavor"
        ? formData.base_price
        : dialogType === "edge"
          ? formData.price
          : dialogType === "dough"
            ? formData.price_adjustment
            : null;
    if (
      priceField !== null &&
      (priceField.trim() === "" || !Number.isFinite(Number(priceField)) || Number(priceField) < 0)
    ) {
      toast.error("Informe um preço válido (zero ou maior)");
      return;
    }

    setIsSubmitting(true);
    try {
      let successMessage = "";
      switch (dialogType) {
        case "size": {
          // Vazio/inválido não é zero: sem preço provado não grava
          // (antes `Number("") || 0` criava tamanho grátis em silêncio).
          const basePrice = parsePizzaMoneyInput(formData.base_price);
          const maxFlavors = parsePizzaIntegerInput(formData.max_flavors, 1, 4);
          const slices = parsePizzaOptionalIntegerInput(formData.slices, 1, 24);
          const diameterCm = parsePizzaOptionalIntegerInput(formData.diameter_cm, 10, 80);
          if (basePrice === null) {
            toast.error("Informe um preço base válido, maior ou igual a zero.");
            return;
          }
          if (maxFlavors === null) {
            toast.error("O máximo de sabores deve ser um número inteiro entre 1 e 4.");
            return;
          }
          if (slices === undefined) {
            toast.error("O número de fatias deve ser um número inteiro entre 1 e 24.");
            return;
          }
          if (diameterCm === undefined) {
            toast.error("O diâmetro deve ser um número inteiro entre 10 e 80 cm.");
            return;
          }
          await PizzaAdminService.upsertSize(businessId, {
            id: editingItem?.id,
            name: formData.name,
            slug: formData.slug || formData.name.toLowerCase().replace(/\s+/g, "-"),
            base_price: basePrice,
            max_flavors: maxFlavors,
            slices,
            diameter_cm: diameterCm,
            display_order: editingItem && "display_order" in editingItem ? editingItem.display_order : catalog?.sizes.length || 0,
            is_available: formData.is_available,
          }, userId);
          successMessage = editingItem ? "Tamanho atualizado" : "Tamanho criado";
          break;
        }
        case "flavor": {
          const basePrice = parsePizzaMoneyInput(formData.base_price);
          if (basePrice === null) {
            toast.error("Informe um preço base válido, maior ou igual a zero.");
            return;
          }
          await PizzaAdminService.upsertFlavor(businessId, {
            id: editingItem?.id,
            name: formData.name,
            description: formData.description || null,
            base_price: basePrice,
            ingredients: formData.ingredients.split(",").map((i) => i.trim()).filter(Boolean),
            allergens: formData.allergens.split(",").map((a) => a.trim()).filter(Boolean),
            is_available: formData.is_available,
            is_vegetarian: formData.is_vegetarian,
            is_vegan: formData.is_vegan,
            is_spicy: formData.is_spicy,
            display_order: editingItem && "display_order" in editingItem ? editingItem.display_order : catalog?.flavors.length || 0,
          }, userId);
          successMessage = editingItem ? "Sabor atualizado" : "Sabor criado";
          break;
        }
        case "edge": {
          const price = parsePizzaMoneyInput(formData.price);
          if (price === null) {
            toast.error("Informe um preço válido, maior ou igual a zero.");
            return;
          }
          await PizzaAdminService.upsertEdge(businessId, {
            id: editingItem?.id,
            name: formData.name,
            description: formData.description || null,
            price,
            is_available: formData.is_available,
            display_order: editingItem && "display_order" in editingItem ? editingItem.display_order : catalog?.edges.length || 0,
          }, userId);
          successMessage = editingItem ? "Borda atualizada" : "Borda criada";
          break;
        }
        case "dough": {
          const priceAdjustment = parsePizzaMoneyInput(formData.price_adjustment);
          if (priceAdjustment === null) {
            toast.error("Informe um ajuste de preço válido, maior ou igual a zero.");
            return;
          }
          await PizzaAdminService.upsertDough(businessId, {
            id: editingItem?.id,
            name: formData.name,
            description: formData.description || null,
            price_adjustment: priceAdjustment,
            is_available: formData.is_available,
            display_order: editingItem && "display_order" in editingItem ? editingItem.display_order : catalog?.doughs.length || 0,
          }, userId);
          successMessage = editingItem ? "Massa atualizada" : "Massa criada";
          break;
        }
        case "config":
          await PizzaAdminService.upsertConfig(businessId, {
            default_price_rule: configForm.default_price_rule,
            allow_half_half: configForm.allow_half_half,
            allow_three_flavors: configForm.allow_three_flavors,
            allow_four_flavors: configForm.allow_four_flavors,
            // Sem isto o serviço assume is_active=true e salvar a config
            // reativava silenciosamente um nicho desativado.
            is_active: catalog?.config.is_active ?? true,
          }, userId);
          successMessage = "Configuracoes atualizadas";
          break;
      }
      const refreshed = await loadCatalog();
      closeDialog();
      if (refreshed === "ok" && successMessage) {
        toast.success(successMessage);
      } else if (refreshed === "error") {
        toast.warning(
          `${successMessage}, mas não foi possível recarregar o catálogo.`,
        );
      }
    } catch (err) {
      toast.error(getFriendlyErrorMessage(err, "Erro ao salvar"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleAvailability = async (type: DialogType, item: PizzaSize | PizzaFlavor | PizzaEdge | PizzaDough) => {
    try {
      if (!type || type === "config") return;

      const tableMap: Record<Exclude<DialogType, null | "config">, "pizza_sizes" | "pizza_flavors" | "pizza_edges" | "pizza_doughs"> = {
        size: "pizza_sizes",
        flavor: "pizza_flavors",
        edge: "pizza_edges",
        dough: "pizza_doughs",
      };

      const tableName = getRecordValue(tableMap, type);
      if (!tableName) return;

      await PizzaAdminService.setAvailability(tableName, item.id, !item.is_available, businessId, userId);
      const refreshed = await loadCatalog();
      if (refreshed === "ok") {
        toast.success("Status atualizado");
      } else if (refreshed === "error") {
        toast.warning(
          "Status atualizado, mas não foi possível recarregar o catálogo.",
        );
      }
    } catch (err) {
      toast.error("Erro ao atualizar status");
    }
  };

  const openConfigDialog = () => {
    if (!catalog) return;
    setConfigForm({
      default_price_rule: catalog.config.default_price_rule,
      allow_half_half: catalog.config.allow_half_half,
      allow_three_flavors: catalog.config.allow_three_flavors,
      allow_four_flavors: catalog.config.allow_four_flavors,
    });
    setDialogType("config");
    setDialogOpen(true);
  };

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Pizzaria</CardTitle>
          <CardDescription>Configuração do nicho completo de pizzaria</CardDescription>
        </CardHeader>
        <CardContent>
          <p role="alert" className="text-sm text-destructive">{error}</p>
          <Button size="sm" variant="outline" className="mt-3 h-11" onClick={() => void loadCatalog()}>
            Tentar novamente
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!catalog) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Pizzaria</CardTitle>
          <CardDescription>Carregando configurações...</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Nicho Pizzaria</CardTitle>
            <CardDescription>
              Configure tamanhos, sabores, limites, bordas, massas e regra de preço.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Badge>Completo</Badge>
            <Button size="sm" variant="outline" className="h-11" onClick={openConfigDialog}>
              Editar
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border p-3">
            <p className="text-sm font-medium">Regra de preço padrão</p>
            <p className="text-sm text-muted-foreground">{catalog.config.default_price_rule}</p>
          </div>
          <div className="rounded-lg border p-3">
            <p className="text-sm font-medium">Limites ativos</p>
            <p className="text-sm text-muted-foreground">
              2 sabores: {catalog.config.allow_half_half ? "sim" : "não"} · 3 sabores:{" "}
              {catalog.config.allow_three_flavors ? "sim" : "não"} · 4 sabores:{" "}
              {catalog.config.allow_four_flavors ? "sim" : "não"}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Tamanhos</CardTitle>
            <CardDescription>Broto, pequena, média, grande e família com limite de sabores.</CardDescription>
          </div>
          <Button size="sm" className="h-11" onClick={() => openDialog("size")}>Adicionar</Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {catalog.sizes.length ? (
            catalog.sizes.map((size) => (
              <div key={size.id} className="flex items-center justify-between rounded-lg border p-3">
                <div className="flex items-center gap-3">
                  <Switch
              className="relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']"
                    aria-label={`${size.is_available ? "Desativar" : "Ativar"} disponibilidade de ${size.name}`}
                    checked={size.is_available}
                    onCheckedChange={() => handleToggleAvailability("size", size)}
                  />
                  <span className="font-medium">{size.name}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm text-muted-foreground">
                    até {size.max_flavors} sabor(es) · {formatBrl(size.base_price)}
                  </span>
                  <Button variant="ghost" size="sm" className="h-11" onClick={() => openDialog("size", size)}>Editar</Button>
                </div>
              </div>
            ))
          ) : (
            <EmptyState label="tamanhos" />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Sabores</CardTitle>
            <CardDescription>Sabores podem ser marcados como indisponiveis sem remover historico.</CardDescription>
          </div>
          <Button size="sm" className="h-11" onClick={() => openDialog("flavor")}>Adicionar</Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {catalog.flavors.length ? (
            catalog.flavors.map((flavor) => (
              <div key={flavor.id} className="flex items-center justify-between rounded-lg border p-3">
                <div className="flex items-center gap-3">
                  <Switch
              className="relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']"
                    aria-label={`${flavor.is_available ? "Desativar" : "Ativar"} disponibilidade de ${flavor.name}`}
                    checked={flavor.is_available}
                    onCheckedChange={() => handleToggleAvailability("flavor", flavor)}
                  />
                  <span className="font-medium">{flavor.name}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm text-muted-foreground">
                    {formatBrl(flavor.base_price)} · {flavor.is_available ? "disponível" : "indisponível"}
                  </span>
                  <Button variant="ghost" size="sm" className="h-11" onClick={() => openDialog("flavor", flavor)}>Editar</Button>
                </div>
              </div>
            ))
          ) : (
            <EmptyState label="sabores" />
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Bordas</CardTitle>
              <CardDescription>Catupiry, cheddar, chocolate e outras.</CardDescription>
            </div>
            <Button size="sm" className="h-11" onClick={() => openDialog("edge")}>Adicionar</Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {catalog.edges.length ? (
              catalog.edges.map((edge) => (
                <div key={edge.id} className="flex items-center justify-between rounded-lg border p-3">
                  <div className="flex items-center gap-3">
                    <Switch
              className="relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']"
                      aria-label={`${edge.is_available ? "Desativar" : "Ativar"} disponibilidade de ${edge.name}`}
                      checked={edge.is_available}
                      onCheckedChange={() => handleToggleAvailability("edge", edge)}
                    />
                    <span className="font-medium">{edge.name}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-muted-foreground">{formatBrl(edge.price)}</span>
                    <Button variant="ghost" size="sm" className="h-11" onClick={() => openDialog("edge", edge)}>Editar</Button>
                  </div>
                </div>
              ))
            ) : (
              <EmptyState label="bordas" />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Massas</CardTitle>
              <CardDescription>Tradicional, fina, pan e outras massas.</CardDescription>
            </div>
            <Button size="sm" className="h-11" onClick={() => openDialog("dough")}>Adicionar</Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {catalog.doughs.length ? (
              catalog.doughs.map((dough) => (
                <div key={dough.id} className="flex items-center justify-between rounded-lg border p-3">
                  <div className="flex items-center gap-3">
                    <Switch
              className="relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']"
                      aria-label={`${dough.is_available ? "Desativar" : "Ativar"} disponibilidade de ${dough.name}`}
                      checked={dough.is_available}
                      onCheckedChange={() => handleToggleAvailability("dough", dough)}
                    />
                    <span className="font-medium">{dough.name}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-muted-foreground">
                      + {formatBrl(dough.price_adjustment)}
                    </span>
                    <Button variant="ghost" size="sm" className="h-11" onClick={() => openDialog("dough", dough)}>Editar</Button>
                  </div>
                </div>
              ))
            ) : (
              <EmptyState label="massas" />
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialogType === "config"
                ? "Editar Configuracoes"
                : editingItem
                  ? "Editar"
                  : "Adicionar"}{" "}
              {dialogType === "size" && "Tamanho"}
              {dialogType === "flavor" && "Sabor"}
              {dialogType === "edge" && "Borda"}
              {dialogType === "dough" && "Massa"}
            </DialogTitle>
            <DialogDescription>
              {dialogType === "config"
                ? "Configure as regras de preço e limites de sabores."
                : `Preencha os dados abaixo para ${editingItem ? "atualizar" : "criar"} o item.`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4 max-h-[60vh] overflow-y-auto pr-2">
            {dialogType === "config" && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="default_price_rule">Regra de preço padrão</Label>
                  <select
                    id="default_price_rule"
                    value={configForm.default_price_rule}
                    onChange={(e) => setConfigForm({ ...configForm, default_price_rule: e.target.value as PizzaPriceRuleType })}
                    className="h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="highest_price">Maior preço (padrão)</option>
                    <option value="average_price">Média simples</option>
                    <option value="weighted_average">Média ponderada</option>
                    <option value="fixed_base_plus_flavors">Preço base + sabores</option>
                  </select>
                </div>
                <div className="space-y-3 rounded-lg border p-4">
                  <p className="text-sm font-medium">Limites de sabores permitidos</p>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="allow_half_half" className="text-sm">Permitir 2 sabores (meio a meio)</Label>
                    <Switch
              className="relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']"
                      id="allow_half_half"
                      checked={configForm.allow_half_half}
                      onCheckedChange={(checked) => setConfigForm({ ...configForm, allow_half_half: checked })}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="allow_three_flavors" className="text-sm">Permitir 3 sabores</Label>
                    <Switch
              className="relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']"
                      id="allow_three_flavors"
                      checked={configForm.allow_three_flavors}
                      onCheckedChange={(checked) => setConfigForm({ ...configForm, allow_three_flavors: checked })}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="allow_four_flavors" className="text-sm">Permitir 4 sabores</Label>
                    <Switch
              className="relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']"
                      id="allow_four_flavors"
                      checked={configForm.allow_four_flavors}
                      onCheckedChange={(checked) => setConfigForm({ ...configForm, allow_four_flavors: checked })}
                    />
                  </div>
                </div>
              </>
            )}

            {dialogType !== "config" && (
              <div className="space-y-2">
                <Label htmlFor="name">Nome</Label>
                <Input className="h-11"
                  id="name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Ex: Calabresa"
                />
              </div>
            )}

            {(dialogType === "flavor" || dialogType === "edge" || dialogType === "dough") && (
              <div className="space-y-2">
                <Label htmlFor="description">Descrição</Label>
                <Input className="h-11"
                  id="description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Ex: molho de tomate, mussarela e manjericão"
                />
              </div>
            )}

            {(dialogType === "size" || dialogType === "flavor") && (
              <div className="space-y-2">
                <Label htmlFor="base_price">Preço base (R$)</Label>
                <Input className="h-11"
                  id="base_price"
                  type="number"
                  step="0.01"
                  value={formData.base_price}
                  onChange={(e) => setFormData({ ...formData, base_price: e.target.value })}
                  placeholder="0.00"
                />
              </div>
            )}

            {dialogType === "size" && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="slug">Slug (identificador único)</Label>
                  <Input className="h-11"
                    id="slug"
                    value={formData.slug}
                    onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
                    placeholder="Ex: grande-familia (opcional)"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="max_flavors">Máximo de sabores</Label>
                    <Input className="h-11"
                      id="max_flavors"
                      type="number"
                      min={1}
                      max={4}
                      value={formData.max_flavors}
                      onChange={(e) => setFormData({ ...formData, max_flavors: e.target.value })}
                      placeholder="1"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="slices">Número de fatias</Label>
                    <Input className="h-11"
                      id="slices"
                      type="number"
                      min={1}
                      max={24}
                      value={formData.slices}
                      onChange={(e) => setFormData({ ...formData, slices: e.target.value })}
                      placeholder="8"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="diameter_cm">Diâmetro (cm)</Label>
                  <Input className="h-11"
                    id="diameter_cm"
                    type="number"
                    min={10}
                    max={80}
                    value={formData.diameter_cm}
                    onChange={(e) => setFormData({ ...formData, diameter_cm: e.target.value })}
                    placeholder="35"
                  />
                </div>
              </>
            )}

            {dialogType === "flavor" && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="ingredients">Ingredientes (separados por vírgula)</Label>
                  <Input className="h-11"
                    id="ingredients"
                    value={formData.ingredients}
                    onChange={(e) => setFormData({ ...formData, ingredients: e.target.value })}
                    placeholder="Ex: tomate, mussarela, manjericão"
                  />
                </div>
                <div className="space-y-3 rounded-lg border p-4">
                  <p className="text-sm font-medium">Características do sabor</p>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="is_vegetarian" className="text-sm">Vegetariano</Label>
                    <Switch
                      className="relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']"
                      id="is_vegetarian"
                      checked={formData.is_vegetarian}
                      onCheckedChange={(checked) =>
                        setFormData((prev) => ({ ...prev, is_vegetarian: checked }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="is_vegan" className="text-sm">Vegano</Label>
                    <Switch
                      className="relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']"
                      id="is_vegan"
                      checked={formData.is_vegan}
                      onCheckedChange={(checked) =>
                        setFormData((prev) => ({ ...prev, is_vegan: checked }))
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="is_spicy" className="text-sm">Picante</Label>
                    <Switch
                      className="relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']"
                      id="is_spicy"
                      checked={formData.is_spicy}
                      onCheckedChange={(checked) =>
                        setFormData((prev) => ({ ...prev, is_spicy: checked }))
                      }
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="allergens">Alérgenos (separados por vírgula)</Label>
                  <Input className="h-11"
                    id="allergens"
                    value={formData.allergens}
                    onChange={(e) => setFormData({ ...formData, allergens: e.target.value })}
                    placeholder="Ex: lactose, glúten"
                  />
                </div>
              </>
            )}

            {dialogType === "edge" && (
              <div className="space-y-2">
                <Label htmlFor="price">Preço (R$)</Label>
                <Input className="h-11"
                  id="price"
                  type="number"
                  step="0.01"
                  value={formData.price}
                  onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                  placeholder="0.00"
                />
              </div>
            )}

            {dialogType === "dough" && (
              <div className="space-y-2">
                <Label htmlFor="price_adjustment">Ajuste de preço (R$)</Label>
                <Input className="h-11"
                  id="price_adjustment"
                  type="number"
                  step="0.01"
                  value={formData.price_adjustment}
                  onChange={(e) => setFormData({ ...formData, price_adjustment: e.target.value })}
                  placeholder="0.00"
                />
              </div>
            )}

            {dialogType !== "config" && (
              <div className="flex items-center gap-2 pt-2">
                <Switch
              className="relative after:absolute after:inset-x-0 after:-inset-y-2.5 after:rounded-full after:content-['']"
                  id="is_available"
                  checked={formData.is_available}
                  onCheckedChange={(checked) => setFormData({ ...formData, is_available: checked })}
                />
                <Label htmlFor="is_available">Disponível</Label>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeDialog} disabled={isSubmitting}>
              Cancelar
            </Button>
            <Button onClick={handleSubmit} disabled={isSubmitting}>
              {isSubmitting ? "Salvando..." : (dialogType === "config" ? "Salvar" : (editingItem ? "Atualizar" : "Criar"))}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}