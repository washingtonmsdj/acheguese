import { useCallback, useEffect, useMemo, useState } from "react";
import { formatBrlFromCents } from "@/shared/utils/currency";
import { type MenuItem, type MenuOptionGroup, type PlaceMenu } from "./foodMenus";

/** group.id â†’ ids das opÃ§Ãµes escolhidas. */
export type Picks = Record<string, string[]>;

/** O que fica salvo no aparelho: sÃ³ ids. Nome e preÃ§o sÃ£o sempre lidos do cardÃ¡pio atual. */
export type CartLine = { key: string; itemId: string; picks: Picks; qty: number; note: string };

export type ResolvedLine = CartLine & {
  item: MenuItem;
  optionLabels: string[];
  unitCents: number;
  totalCents: number;
};

const STORAGE_PREFIX = "achegue-se:carrinho:v1:";
export const MAX_QTY = 20;
export const MAX_CART_LINES = 100;
const MAX_ID_LENGTH = 200;
const MAX_PICK_GROUPS = 20;
const MAX_PICK_IDS = 50;
const MAX_STORED_SCAN = 500;
const MAX_CHANGE_CENTS = 10_000_000;
/** Identidade estável: deps de effect/memo não mudam a cada render. */
const EMPTY_CART_LINES: CartLine[] = [];

function cleanId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= MAX_ID_LENGTH ? trimmed : null;
}

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function cleanCents(value: number): number | null {
  return Number.isFinite(value) ? Math.round(value) : null;
}

/** Preco de tela: base <=0/nao-finita e dado sujo, nao item gratis (mesma regra da ponte do motor, O13). null = a confirmar. Opcao pode custar 0 (sem acrescimo); item gratis explicito exige marcador proprio. */
export function safePriceCents(value: number): number | null {
  const cents = cleanCents(value);
  return cents !== null && cents > 0 ? cents : null;
}

/** Taxa de tela: negativa/nao-finita vira "a combinar" (null), nunca desconto nem NaN. */
export function safeFeeCents(value: number | null | undefined): number | null {
  if (value == null) return null;
  const cents = cleanCents(value);
  return cents !== null && cents >= 0 ? cents : null;
}

/** Pedido minimo de tela: so vale finito e positivo; resto nao bloqueia nem exibe. */
export function safeMinOrderCents(value: number | undefined): number | null {
  if (value == null) return null;
  const cents = cleanCents(value);
  return cents !== null && cents > 0 ? cents : null;
}

/**
 * Unitario que a tela mostra na folha do item, mesma regra da sacola
 * (resolveLine): base invalida ou opcao nao-finita = null (nao adiciona);
 * ajuste de variante pode ser negativo, piso zero.
 */
export function itemUnitCents(item: MenuItem, picks: Picks): number | null {
  const baseCents = safePriceCents(item.priceCents);
  if (baseCents === null) return null;
  // Mesma regra da sacola (validatePicks/resolveLine): grupo que nao existe
  // mais ou opcao repetida nao pode ser ignorado nem cobrar duas vezes na
  // folha. Min/max ficam de fora: a folha mostra o total antes de escolher.
  const groups = item.groups ?? [];
  for (const [groupId, ids] of Object.entries(picks)) {
    if (!Array.isArray(ids) || new Set(ids).size !== ids.length) return null;
    if (ids.length > 0 && !groups.some((g) => g.id === groupId)) return null;
  }
  let extra = 0;
  for (const g of item.groups ?? []) {
    for (const id of picks[g.id] ?? []) {
      const opt = g.options.find((o) => o.id === id);
      if (!opt) return null;
      const optCents = cleanCents(opt.priceCents);
      if (optCents === null) return null;
      extra += optCents;
    }
  }
  return Math.max(0, baseCents + extra);
}

/** Picks salvos/adulterados: ids limpos, sem repetida, com teto. null = estrutura invalida. */
export function sanitizePicks(picks: unknown): Picks | null {
  if (!picks || typeof picks !== "object" || Array.isArray(picks)) return null;
  const entries = Object.entries(picks as Record<string, unknown>);
  if (entries.length > MAX_PICK_GROUPS) return null;
  const clean: Picks = {};
  for (const [group, ids] of entries) {
    const cleanGroup = cleanId(group);
    if (!cleanGroup || !Array.isArray(ids) || ids.length > MAX_PICK_IDS) return null;
    const cleanIds: string[] = [];
    for (const id of ids) {
      const cleanOption = cleanId(id);
      if (!cleanOption) return null;
      if (!cleanIds.includes(cleanOption)) cleanIds.push(cleanOption);
    }
    if (cleanIds.length) {
      const existing = clean[cleanGroup] ?? [];
      clean[cleanGroup] = [...new Set([...existing, ...cleanIds])];
    }
  }
  return clean;
}

export function findItem(menu: PlaceMenu, itemId: string): MenuItem | null {
  for (const section of menu.sections) {
    const found = section.items.find((i) => i.id === itemId);
    if (found) return found;
  }
  return null;
}

export function lineKey(itemId: string, picks: Picks, note: string): string {
  const normalized = Object.keys(picks)
    .sort()
    .map((g) => `${g}=${[...picks[g]].sort().join(",")}`)
    .join("|");
  return `${itemId}#${normalized}#${note.trim().toLowerCase()}`;
}

/** Erros de escolha por grupo (vazio = tudo certo). */
export function validatePicks(item: MenuItem, picks: Picks): Record<string, string> {
  const errors: Record<string, string> = {};
  const groups = item.groups ?? [];
  // Carrinho salvo pode vir de cardapio antigo/adulterado: grupo que nao existe
  // mais ou opcao repetida nao pode cobrar duas vezes nem passar em silencio.
  Object.keys(picks).forEach((id) => {
    if (!groups.some((g) => g.id === id)) errors[id] = "Opcao indisponivel";
  });
  groups.forEach((g) => {
    const rawChosen = picks[g.id];
    if (rawChosen !== undefined && !Array.isArray(rawChosen)) errors[g.id] = "Opcao invalida";
    const chosen = Array.isArray(rawChosen) ? rawChosen : [];
    if (new Set(chosen).size !== chosen.length) errors[g.id] = "Opcao repetida";
    const n = chosen.length;
    if (n < g.min) errors[g.id] = g.min === 1 ? "Escolha uma opÃ§Ã£o" : `Escolha pelo menos ${g.min}`;
    else if (n > g.max) errors[g.id] = `Escolha no mÃ¡ximo ${g.max}`;
  });
  return errors;
}

export function groupHint(g: MenuOptionGroup): string {
  if (g.min >= 1 && g.max === 1) return "ObrigatÃ³rio Â· escolha 1";
  if (g.min >= 1) return `ObrigatÃ³rio Â· escolha de ${g.min} a ${g.max}`;
  return g.max === 1 ? "Opcional Â· escolha 1" : `Opcional Â· atÃ© ${g.max}`;
}

export function resolveLine(menu: PlaceMenu, line: CartLine): ResolvedLine | null {
  const item = findItem(menu, line.itemId);
  if (!item) return null;
  const qty = cleanQty(line.qty);
  if (qty <= 0) return null;
  // Preco vem do cardapio/motor: base <=0 ou nao-finita e dado sujo,
  // nao item gratis. Ajuste de variante pode ser negativo (mais barata),
  // mas o unitario nunca fica abaixo de zero.
  const baseCents = safePriceCents(item.priceCents);
  if (baseCents === null) return null;
  if (Object.keys(validatePicks(item, line.picks)).length > 0) return null;
  let extra = 0;
  const optionLabels: string[] = [];
  for (const g of item.groups ?? []) {
    for (const id of line.picks[g.id] ?? []) {
      const opt = g.options.find((o) => o.id === id);
      if (!opt) return null;
      const optCents = cleanCents(opt.priceCents);
      if (optCents === null) return null;
      extra += optCents;
      optionLabels.push(optCents > 0 ? `${opt.name} (+${formatBrlFromCents(optCents)})` : opt.name);
    }
  }
  const unitCents = Math.max(0, baseCents + extra);
  return { ...line, qty, item, optionLabels, unitCents, totalCents: unitCents * qty };
}

/** Sanitiza carrinho salvo: funde linhas iguais (mesma chave) somando ate o teto. */
export function sanitizeStoredCart(data: unknown): CartLine[] {
  if (!Array.isArray(data)) return [];
  const merged = new Map<string, CartLine>();
  for (const l of data.slice(0, MAX_STORED_SCAN)) {
    if (!l || typeof l !== "object") continue;
    const c = l as Record<string, unknown>;
    const itemId = cleanId(c.itemId);
    if (
      !itemId ||
      typeof c.qty !== "number" || !Number.isFinite(c.qty) || c.qty <= 0 ||
      typeof c.note !== "string"
    ) continue;
    const picks = sanitizePicks(c.picks);
    if (picks === null) continue;
    const qty = Math.min(MAX_QTY, Math.floor(c.qty));
    if (qty <= 0) continue;
    const note = c.note.trim().slice(0, 140);
    const key = lineKey(itemId, picks, note);
    const same = merged.get(key);
    if (same) same.qty = Math.min(MAX_QTY, same.qty + qty);
    else if (merged.size < MAX_CART_LINES) merged.set(key, { key, itemId, picks, qty, note });
  }
  return [...merged.values()];
}

function cleanQty(qty: number): number {
  return Number.isFinite(qty) ? Math.min(MAX_QTY, Math.floor(qty)) : 0;
}

function readStored(placeId: number): CartLine[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + placeId);
    if (!raw) return [];
    return sanitizeStoredCart(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

/** Carrinho de um estabelecimento. Fica sÃ³ neste aparelho (localStorage), nunca vai para a URL. */
export function useCart(placeId: number, menu: PlaceMenu | null) {
  // Trocar de restaurante na mesma rota nao pode carregar (nem gravar) o
  // carrinho do anterior: estado e sempre amarrado ao placeId dele.
  const [state, setState] = useState(() => ({ placeId, lines: readStored(placeId) }));
  if (state.placeId !== placeId) setState({ placeId, lines: readStored(placeId) });
  const stored = state.placeId === placeId ? state.lines : EMPTY_CART_LINES;
  const setStored = useCallback(
    (updater: CartLine[] | ((prev: CartLine[]) => CartLine[])) => {
      setState((prev) => {
        const base = prev.placeId === placeId ? prev.lines : readStored(placeId);
        return { placeId, lines: typeof updater === "function" ? updater(base) : updater };
      });
    },
    [placeId],
  );

  useEffect(() => {
    if (state.placeId !== placeId) return;
    try {
      if (stored.length) window.localStorage.setItem(STORAGE_PREFIX + placeId, JSON.stringify(stored));
      else window.localStorage.removeItem(STORAGE_PREFIX + placeId);
    } catch {
      /* armazenamento indisponÃ­vel: o carrinho vale sÃ³ nesta visita */
    }
  }, [stored, placeId, state.placeId]);

  const lines = useMemo<ResolvedLine[]>(
    () => (menu ? stored.map((l) => resolveLine(menu, l)).filter((l): l is ResolvedLine => l !== null) : []),
    [stored, menu],
  );
  const count = lines.reduce((sum, l) => sum + l.qty, 0);
  const subtotalCents = lines.reduce((sum, l) => sum + l.totalCents, 0);

  const add = useCallback((itemId: string, picks: Picks, qty: number, note: string) => {
    const clean = cleanQty(qty);
    const cleanItemId = cleanId(itemId);
    if (clean <= 0 || !cleanItemId) return;
    // Opcao repetida/em branco nao pode entrar: a linha sumiria na resolucao.
    const cleanPicks = sanitizePicks(picks) ?? {};
    const cleanNote = cleanText(note, 140);
    const key = lineKey(cleanItemId, cleanPicks, cleanNote);
    setStored((prev) => {
      const same = prev.find((l) => l.key === key);
      if (same) return prev.map((l) => (l.key === key ? { ...l, qty: Math.min(MAX_QTY, l.qty + clean) } : l));
      if (prev.length >= MAX_CART_LINES) return prev;
      return [...prev, { key, itemId: cleanItemId, picks: cleanPicks, qty: clean, note: cleanNote }];
    });
  }, [setStored]);

  const setQty = useCallback((key: string, qty: number) => {
    setStored((prev) =>
      cleanQty(qty) <= 0 ? prev.filter((l) => l.key !== key) : prev.map((l) => (l.key === key ? { ...l, qty: cleanQty(qty) } : l)),
    );
  }, [setStored]);

  /** Soma (ou subtrai) unidades de uma linha; usado pelo "Desfazer". */
  const bump = useCallback((key: string, delta: number) => {
    setStored((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, qty: Math.min(MAX_QTY, l.qty + (Number.isFinite(delta) ? Math.trunc(delta) : 0)) } : l))
        .filter((l) => l.qty > 0),
    );
  }, [setStored]);

  const clear = useCallback(() => setStored([]), [setStored]);

  /** Quantos de cada item (somando variaÃ§Ãµes) jÃ¡ estÃ£o no pedido. */
  const qtyByItem = useMemo(() => {
    const map = new Map<string, number>();
    lines.forEach((l) => map.set(l.itemId, (map.get(l.itemId) ?? 0) + l.qty));
    return map;
  }, [lines]);

  return { lines, count, subtotalCents, qtyByItem, add, setQty, bump, clear };
}

/* â”€â”€ mensagem do pedido â”€â”€ */
export type OrderMode = "entrega" | "retirada";
/** 50, 50,00, 1.250,50 -> centavos; vazio/invalido -> null. */
export function parseChangeForCents(raw: string): number | null {
  const t = raw.trim().replace(/^R\$\s*/i, "");
  if (!t) return null;
  const m = /^(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const cents = Number(m[1].replace(/\./g, "")) * 100 + Number((m[2] ?? "0").padEnd(2, "0"));
  return cents > 0 && cents <= MAX_CHANGE_CENTS ? cents : null;
}

/** Pagamento em dinheiro: payments vem livre do motor/perfil, nao so "Dinheiro". */
export function isCashPayment(payment: string): boolean {
  const p = payment.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return /dinheiro|especie|\bcash\b/.test(p);
}

export type Customer = { name: string; address: string; reference: string; payment: string; changeFor: string; note: string };

export type OrderSendOutcome = "whatsapp" | "copied" | "preview";

/**
 * Envio do pedido sem sucesso falso: `window.open` bloqueado (popup) retorna
 * null, e a tela nao pode dizer "aberto no WhatsApp". Cai para copiar a
 * mensagem e, sem clipboard, para a previa manual.
 */
export async function sendOrderMessage({
  href,
  text,
  open,
  copy,
}: {
  href: string | null;
  text: string;
  open: (href: string) => unknown;
  copy: (text: string) => Promise<void>;
}): Promise<OrderSendOutcome> {
  if (href && open(href)) return "whatsapp";
  try {
    await copy(text);
    return "copied";
  } catch {
    return "preview";
  }
}

export function buildOrderText({
  placeName,
  lines,
  mode,
  subtotalCents: _subtotalInformado,
  feeCents,
  feeKnown,
  customer,
}: {
  placeName: string;
  lines: ResolvedLine[];
  mode: OrderMode;
  subtotalCents: number;
  feeCents: number;
  feeKnown: boolean;
  customer: Customer;
}): string {
  // Subtotal sempre recalculado das linhas: valor informado velho/adulterado
  // nao vira desconto nem acrescimo na mensagem do pedido.
  void _subtotalInformado;
  const safeLines = lines.filter((l) => cleanQty(l.qty) > 0 && Number.isFinite(l.totalCents));
  const subtotal = safeLines.reduce((sum, l) => sum + Math.max(0, Math.round(l.totalCents)), 0);
  const fee = safeFeeCents(feeCents);
  const feeValida = feeKnown && fee !== null;
  const feeFinal = feeValida ? fee : 0;
  const out: string[] = [`Olá, ${cleanText(placeName, 120)}! Quero fazer um pedido pelo Achegue-se:`, ""];
  safeLines.forEach((l) => {
    out.push(`*${cleanQty(l.qty)}x ${cleanText(l.item.name, 200)}* — ${formatBrlFromCents(Math.max(0, Math.round(l.totalCents)))}`);
    if (l.optionLabels.length) out.push(`   ${l.optionLabels.map((label) => cleanText(label, 200)).join(", ")}`);
    if (cleanText(l.note, 140)) out.push(`   Obs.: ${cleanText(l.note, 140)}`);
  });
  out.push("");
  out.push(`Subtotal: ${formatBrlFromCents(subtotal)}`);
  if (mode === "entrega") {
    out.push(feeValida ? `Taxa de entrega: ${formatBrlFromCents(feeFinal)}` : "Taxa de entrega: a combinar");
    if (feeValida) out.push(`*Total: ${formatBrlFromCents(subtotal + feeFinal)}*`);
  } else {
    out.push(`*Total: ${formatBrlFromCents(subtotal)}*`);
  }
  out.push("");
  out.push(mode === "entrega" ? "*Entrega*" : "*Retirada no local*");
  out.push(`Nome: ${cleanText(customer.name, 120)}`);
  if (mode === "entrega") {
    out.push(`Endereço: ${cleanText(customer.address, 300)}`);
    if (cleanText(customer.reference, 200)) out.push(`Referência: ${cleanText(customer.reference, 200)}`);
  }
  const payment = cleanText(customer.payment, 80);
  if (payment) out.push(`Pagamento: ${payment}`);
  const changeCents = isCashPayment(payment) ? parseChangeForCents(customer.changeFor) : null;
  if (changeCents !== null) out.push(`Troco para: ${formatBrlFromCents(changeCents)}`);
  if (cleanText(customer.note, 500)) out.push(`Observações: ${cleanText(customer.note, 500)}`);
  out.push("");
  out.push("Peço que confirmem o valor e o prazo. Obrigado!");
  return out.join("\n");
}
