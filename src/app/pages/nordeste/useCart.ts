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
    const chosen = picks[g.id] ?? [];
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
  if (Object.keys(validatePicks(item, line.picks)).length > 0) return null;
  let extra = 0;
  const optionLabels: string[] = [];
  for (const g of item.groups ?? []) {
    for (const id of line.picks[g.id] ?? []) {
      const opt = g.options.find((o) => o.id === id);
      if (!opt) return null;
      extra += opt.priceCents;
      optionLabels.push(opt.priceCents > 0 ? `${opt.name} (+${formatBrlFromCents(opt.priceCents)})` : opt.name);
    }
  }
  const unitCents = item.priceCents + extra;
  return { ...line, item, optionLabels, unitCents, totalCents: unitCents * line.qty };
}

/** Sanitiza carrinho salvo: funde linhas iguais (mesma chave) somando ate o teto. */
export function sanitizeStoredCart(data: unknown): CartLine[] {
  if (!Array.isArray(data)) return [];
  const merged = new Map<string, CartLine>();
  for (const l of data) {
    if (!l || typeof l !== "object") continue;
    const c = l as Record<string, unknown>;
    if (
      typeof c.itemId !== "string" || !c.itemId ||
      typeof c.qty !== "number" || !Number.isFinite(c.qty) || c.qty <= 0 ||
      typeof c.note !== "string" ||
      typeof c.picks !== "object" || c.picks === null || Array.isArray(c.picks)
    ) continue;
    const picks: Picks = {};
    let bad = false;
    for (const [group, ids] of Object.entries(c.picks as Record<string, unknown>)) {
      if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) { bad = true; break; }
      const clean = [...new Set(ids as string[])];
      if (clean.length) picks[group] = clean;
    }
    if (bad) continue;
    const qty = Math.min(MAX_QTY, Math.floor(c.qty));
    if (qty <= 0) continue;
    const note = c.note.trim().slice(0, 140);
    const key = lineKey(c.itemId, picks, note);
    const same = merged.get(key);
    if (same) same.qty = Math.min(MAX_QTY, same.qty + qty);
    else merged.set(key, { key, itemId: c.itemId, picks, qty, note });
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
  const stored = state.placeId === placeId ? state.lines : [];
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
    if (clean <= 0) return;
    const cleanNote = note.trim().slice(0, 140);
    const key = lineKey(itemId, picks, cleanNote);
    setStored((prev) => {
      const same = prev.find((l) => l.key === key);
      if (same) return prev.map((l) => (l.key === key ? { ...l, qty: Math.min(MAX_QTY, l.qty + clean) } : l));
      return [...prev, { key, itemId, picks, qty: clean, note: cleanNote }];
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
  return cents > 0 ? cents : null;
}

/** Pagamento em dinheiro: payments vem livre do motor/perfil, nao so "Dinheiro". */
export function isCashPayment(payment: string): boolean {
  const p = payment.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return /dinheiro|especie|\bcash\b/.test(p);
}

export type Customer = { name: string; address: string; reference: string; payment: string; changeFor: string; note: string };

export function buildOrderText({
  placeName,
  lines,
  mode,
  subtotalCents,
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
  const out: string[] = [`OlÃ¡, ${placeName}! Quero fazer um pedido pelo Achegue-se:`, ""];
  lines.forEach((l) => {
    out.push(`*${l.qty}x ${l.item.name}* â€” ${formatBrlFromCents(l.totalCents)}`);
    if (l.optionLabels.length) out.push(`   ${l.optionLabels.join(", ")}`);
    if (l.note) out.push(`   Obs.: ${l.note}`);
  });
  out.push("");
  out.push(`Subtotal: ${formatBrlFromCents(subtotalCents)}`);
  if (mode === "entrega") {
    out.push(feeKnown ? `Taxa de entrega: ${formatBrlFromCents(feeCents)}` : "Taxa de entrega: a combinar");
    if (feeKnown) out.push(`*Total: ${formatBrlFromCents(subtotalCents + feeCents)}*`);
  } else {
    out.push(`*Total: ${formatBrlFromCents(subtotalCents)}*`);
  }
  out.push("");
  out.push(mode === "entrega" ? "*Entrega*" : "*Retirada no local*");
  out.push(`Nome: ${customer.name.trim()}`);
  if (mode === "entrega") {
    out.push(`EndereÃ§o: ${customer.address.trim()}`);
    if (customer.reference.trim()) out.push(`ReferÃªncia: ${customer.reference.trim()}`);
  }
  if (customer.payment) out.push(`Pagamento: ${customer.payment}`);
  const changeCents = isCashPayment(customer.payment) ? parseChangeForCents(customer.changeFor) : null;
  if (changeCents !== null) out.push(`Troco para: ${formatBrlFromCents(changeCents)}`);
  if (customer.note.trim()) out.push(`ObservaÃ§Ãµes: ${customer.note.trim()}`);
  out.push("");
  out.push("PeÃ§o que confirmem o valor e o prazo. Obrigado!");
  return out.join("\n");
}
