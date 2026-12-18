/**
 * ItemForm - formulário de item do cardápio
 *
 * Orquestra o fluxo de criação/edição; schema, payload e blocos visuais ficam isolados.
 */

import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form';
import { Input } from '@/shared/components/ui/input';
import { Textarea } from '@/shared/components/ui/textarea';
import { Button } from '@/shared/components/ui/button';
import { mediaService } from '@/core/media/services/MediaService';
import { useSessionContext } from '@/core/session';
import { toast } from 'sonner';
import { validateImageFile } from '@/shared/utils/imageOptimizer';
import {
  buildItemFormDefaults,
  buildMenuItemPayload,
  getItemNutritionalInfo,
  itemSchema,
  type ItemFormProps,
  type ItemFormSubmitValues,
  type ItemFormValues,
} from './ItemForm.model';
import {
  CaloriesField,
  ImagePreparationFields,
  InventoryFields,
  PizzaVisualFields,
  PriceCategoryFields,
} from './ItemFormFields';
import {
  DietaryFields,
  FeaturedField,
  MenuItemTextMetadataFields,
} from './ItemFormMetadataFields';
import { getFriendlyErrorMessage } from "@/shared/utils/friendlyError";

export function ItemForm({
  open,
  onClose,
  onSubmit,
  item,
  categories,
  isSubmitting = false,
  allowCategorySelection = true,
  allowImage = true,
  isPizzaria = false,
}: ItemFormProps) {
  const itemNutritionalInfo = getItemNutritionalInfo(item);
  const { activeProfile } = useSessionContext();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageFitMode, setImageFitMode] = useState<'cover' | 'contain'>('cover');
  const [focalPointX, setFocalPointX] = useState(50);
  const [focalPointY, setFocalPointY] = useState(50);

  const form = useForm<ItemFormValues, unknown, ItemFormSubmitValues>({
    resolver: zodResolver(itemSchema),
    defaultValues: buildItemFormDefaults(item),
  });

  // Form montado sempre (open controlado pelo pai, como o CategoryForm):
  // ao abrir, sincroniza com o item alvo pela mesma porta dos defaults
  // p/ nao editar/salvar estado velho de outra abertura. Depende do id:
  // refetch do mesmo item com o dialogo aberto nao atropela a edicao.
  useEffect(() => {
    if (open) {
      form.reset(buildItemFormDefaults(item));
      setImageFitMode('cover');
      setFocalPointX(50);
      setFocalPointY(50);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.id]);

  const handleSubmit = async (values: ItemFormSubmitValues) => {
    const processedValues = buildMenuItemPayload(values, itemNutritionalInfo, {
      allowCategorySelection,
      allowImage,
    });

    const shouldReset = await onSubmit(processedValues);
    if (shouldReset !== false) {
      form.reset(buildItemFormDefaults(null));
      onClose();
    }
  };

  const handleUploadImage = async (file?: File) => {
    if (!file || !activeProfile?.id) {
      toast.error('Não foi possível enviar a imagem.');
      return;
    }

    const validation = validateImageFile(file);
    if (!validation.valid) {
      toast.error(validation.error || 'Arquivo de imagem inválido.');
      return;
    }

    try {
      setUploadingImage(true);
      const upload = await mediaService.uploadMediaAsset(
        activeProfile.id,
        file,
        'gastronomy_menu_item',
        {
          fit: imageFitMode,
          focalPointX: focalPointX / 100,
          focalPointY: focalPointY / 100,
        },
      );
      form.setValue('image_url', upload.reference, { shouldDirty: true, shouldValidate: true });
      toast.success('Imagem enviada com sucesso.');
    } catch (error) {
      const message = getFriendlyErrorMessage(error, 'Erro ao enviar imagem.');
      toast.error(message);
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{item ? 'Editar Item' : 'Novo Item'}</DialogTitle>
          <DialogDescription>
            {item ? 'Atualize as informações do item' : 'Adicione um novo item ao cardápio'}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nome</FormLabel>
                  <FormControl>
                    <Input className="h-11" placeholder="Ex: Pizza Margherita" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Descrição</FormLabel>
                  <FormControl>
                    <Textarea placeholder="Descreva o item..." rows={3} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <PriceCategoryFields
              form={form}
              categories={categories}
              allowCategorySelection={allowCategorySelection}
            />

            <ImagePreparationFields
              form={form}
              allowImage={allowImage}
              uploadingImage={uploadingImage}
              imageFitMode={imageFitMode}
              focalPointX={focalPointX}
              focalPointY={focalPointY}
              fileInputRef={fileInputRef}
              onUploadImage={(file) => void handleUploadImage(file)}
              onImageFitModeChange={setImageFitMode}
              onFocalPointXChange={setFocalPointX}
              onFocalPointYChange={setFocalPointY}
            />

            <InventoryFields form={form} />
            <CaloriesField form={form} />
            {isPizzaria ? <PizzaVisualFields form={form} /> : null}
            <DietaryFields form={form} />
            <MenuItemTextMetadataFields form={form} />
            <FeaturedField form={form} />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Salvando...' : item ? 'Atualizar' : 'Criar'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
