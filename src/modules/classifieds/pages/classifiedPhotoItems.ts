/**
 * Fotos da criação de classificado (onda 302B): arquivo e preview são
 * UM item, nunca duas listas paralelas pareadas por índice.
 *
 * Antes, `photos` era anexado na ordem de seleção e `photoPreviews`
 * na ordem em que cada FileReader terminava (depende do tamanho):
 * a capa exibida podia não ser a primeira foto enviada, e
 * remover/mover pelo índice do preview agia sobre outro arquivo.
 * Remover durante a leitura ainda deixava preview órfão anexado
 * depois, desalinhando todas as posições seguintes.
 *
 * Aqui o preview nasce `null` junto do arquivo e é preenchido por
 * id: conclusão fora de ordem não muda posição, e preview de item
 * já removido é descartado (nunca ressuscita foto removida).
 */
export interface ClassifiedPhotoItem {
  id: string;
  file: File;
  preview: string | null;
}

export function appendClassifiedPhotoItems(
  items: readonly ClassifiedPhotoItem[],
  files: readonly File[],
  createId: () => string,
): { items: ClassifiedPhotoItem[]; added: ClassifiedPhotoItem[] } {
  const added = files.map((file) => ({ id: createId(), file, preview: null }));
  return { items: [...items, ...added], added };
}

export function applyClassifiedPhotoPreview(
  items: readonly ClassifiedPhotoItem[],
  id: string,
  preview: string,
): ClassifiedPhotoItem[] {
  if (!items.some((item) => item.id === id)) {
    return [...items];
  }
  return items.map((item) => (item.id === id ? { ...item, preview } : item));
}

export function removeClassifiedPhotoItem(
  items: readonly ClassifiedPhotoItem[],
  index: number,
): ClassifiedPhotoItem[] {
  return items.filter((_, i) => i !== index);
}

export function moveClassifiedPhotoItem(
  items: readonly ClassifiedPhotoItem[],
  from: number,
  to: number,
): ClassifiedPhotoItem[] {
  if (
    from < 0 ||
    from >= items.length ||
    to < 0 ||
    to >= items.length ||
    from === to
  ) {
    return [...items];
  }
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
