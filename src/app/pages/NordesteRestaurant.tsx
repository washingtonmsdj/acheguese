import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { Link, useParams } from "react-router-dom";
import { KindIcon, Line, OpenBadge } from "./NordesteFoodUi";
import { SEO } from "@/shared/components/seo/SEO";
import { buildPublicAbsoluteUrl } from "@/shared/config/publicAppOrigin";
import NotFound from "./NotFound";
import { SaveButton } from "./NordesteGastronomia";
import { NordesteShell } from "./NordesteShell";
import { areaPath, NORDESTE_HOME } from "./nordeste/areas";
import { normalizeText } from "./nordeste/directoryUtils";
import {
  canonicalFoodCategory,
  findPlaceBySlug,
  placePath,
  foodKind,
  formatDateBR,
  getMenu,
  instagramHref,
  mapsHref,
  openStatus,
  telHref,
  whatsappHref,
  type FoodPlace,
} from "./nordeste/foodCatalog";
import { foodCover } from "./nordeste/foodCovers";
import { loadEngineMenu } from "./nordeste/engineMenu";
import { FOOD_ICONS as I } from "./nordeste/foodIcons";
import { formatBrlFromCents } from "@/shared/utils/currency";
import { placeAttributeLabels, type MenuItem, type MenuOptionGroup, type PlaceMenu } from "./nordeste/foodMenus";
import { getCuisineLabel } from "@/core/verticals/gastronomy/types";
import { COMMUNITY_SHORT } from "./nordeste/territoryMeta";
import {
  MAX_QTY,
  buildOrderText,
  parseChangeForCents,
  isCashPayment,
  itemUnitCents,
  safeFeeCents,
  safeMinOrderCents,
  safePriceCents,
  groupHint,
  sendOrderMessage,
  useCart,
  validatePicks,
  type Customer,
  type OrderMode,
  lineKey,
  type Picks,
  type ResolvedLine,
} from "./nordeste/useCart";
import { scrollBehavior } from "@/shared/components/motion/reducedMotion";

type Cart = ReturnType<typeof useCart>;
type Checkout = {
  mode: OrderMode;
  setMode: (m: OrderMode) => void;
  customer: Customer;
  setCustomer: (patch: Partial<Customer>) => void;
};

const EMPTY_CUSTOMER: Customer = { name: "", address: "", reference: "", payment: "", changeFor: "", note: "" };

/* ───────────── escolha de opções de um item ───────────── */
/* ───────────── folha: arrastar a alça para baixo fecha ───────────── */
const SHEET_DRAG_QUERY = "(max-width: 680px)"; /* só onde a folha sobe de baixo */
const SHEET_CLOSE_DISTANCE = 120; /* px */
const SHEET_CLOSE_SPEED = 0.6; /* px/ms: um puxão rápido também fecha */

/**
 * Alça da folha com gesto real. Soltando antes da distância, a folha volta ao lugar.
 * Teclado e leitor de tela continuam com Esc e o botão Fechar.
 */
function SheetGrabber({ onClose }: { onClose: () => void }) {
  const drag = useRef<{ y: number; t: number; sheet: HTMLElement } | null>(null);
  const onPointerDown = (e: PointerEvent<HTMLSpanElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!window.matchMedia(SHEET_DRAG_QUERY).matches) return;
    const sheet = e.currentTarget.closest<HTMLElement>(".nh-rs-sheet");
    if (!sheet) return;
    drag.current = { y: e.clientY, t: performance.now(), sheet };
    sheet.style.transition = "none";
    try {
      e.currentTarget.setPointerCapture(e.pointerId); /* segue o dedo mesmo fora da alça */
    } catch {
      /* sem captura o gesto ainda funciona dentro da alça */
    }
  };
  const onPointerMove = (e: PointerEvent<HTMLSpanElement>) => {
    const d = drag.current;
    if (d) d.sheet.style.transform = `translateY(${Math.max(0, e.clientY - d.y)}px)`;
  };
  const end = (e: PointerEvent<HTMLSpanElement>) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const dy = Math.max(0, e.clientY - d.y);
    const speed = dy / Math.max(1, performance.now() - d.t);
    const reset = () => {
      d.sheet.style.transform = "";
      d.sheet.style.transition = "";
    };
    if (e.type !== "pointercancel" && (dy > SHEET_CLOSE_DISTANCE || (dy > 40 && speed > SHEET_CLOSE_SPEED))) {
      d.sheet.style.transition = "transform 180ms ease-in";
      d.sheet.style.transform = "translateY(100%)";
      window.setTimeout(() => {
        onClose();
        requestAnimationFrame(reset);
      }, 170);
    } else {
      d.sheet.style.transition = "transform 200ms ease-out";
      d.sheet.style.transform = "";
      window.setTimeout(reset, 210);
    }
  };
  return (
    <span
      className="nh-fd-grabber"
      aria-hidden="true"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
    />
  );
}

function ItemSheet({ item, onClose, onAdd }: { item: MenuItem | null; onClose: () => void; onAdd: (item: MenuItem, picks: Picks, qty: number, note: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (item && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    if (!item && dialog.open) dialog.close();
  }, [item]);

  return (
    <dialog
      ref={ref}
      className="nh-rs-sheet"
      aria-labelledby="nh-rs-item-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {item ? <ItemForm key={item.id} item={item} onClose={onClose} onAdd={onAdd} /> : null}
    </dialog>
  );
}

function ItemForm({ item, onClose, onAdd }: { item: MenuItem; onClose: () => void; onAdd: (item: MenuItem, picks: Picks, qty: number, note: string) => void }) {
  const [picks, setPicks] = useState<Picks>({});
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const noteId = useId();
  const errors = validatePicks(item, picks);

  /* Mesma regra da sacola: preco sujo nao vira total negativo/NaN na folha. */
  const baseCents = safePriceCents(item.priceCents);
  const unitCents = itemUnitCents(item, picks);
  const total = unitCents === null ? null : unitCents * qty;

  const toggle = (g: MenuOptionGroup, optionId: string) => {
    setPicks((prev) => {
      const current = prev[g.id] ?? [];
      if (g.max === 1) return { ...prev, [g.id]: [optionId] };
      if (current.includes(optionId)) return { ...prev, [g.id]: current.filter((x) => x !== optionId) };
      if (current.length >= g.max) return prev;
      return { ...prev, [g.id]: [...current, optionId] };
    });
  };

  const submit = () => {
    if (unitCents === null) return;
    if (Object.keys(errors).length > 0) {
      setTried(true);
      return;
    }
    onAdd(item, picks, qty, note);
  };

  return (
    <div className="nh-rs-sheet-inner">
      <SheetGrabber onClose={onClose} />
      <header className="nh-rs-sheet-head">
        <div>
          <h2 id="nh-rs-item-title">{item.name}</h2>
          {item.description ? <p>{item.description}</p> : null}
          <p className="nh-rs-sheet-price">{baseCents === null ? "Preço a confirmar" : formatBrlFromCents(baseCents)}</p>
        </div>
        <button type="button" className="nh-fd-close" onClick={onClose} aria-label="Fechar"><Line d={I.close} /></button>
      </header>

      <div className="nh-rs-sheet-body">
        {(item.groups ?? []).map((g) => {
          const chosen = picks[g.id] ?? [];
          const single = g.max === 1;
          const full = !single && chosen.length >= g.max;
          return (
            <fieldset key={g.id} className={`nh-rs-group${tried && errors[g.id] ? " has-error" : ""}`}>
              <legend>
                <span>{g.title}</span>
                <small className={g.min > 0 ? "is-required" : undefined}>{groupHint(g)}</small>
              </legend>
              {g.options.map((o) => {
                const checked = chosen.includes(o.id);
                return (
                  <label key={o.id} className={`nh-rs-opt${checked ? " is-checked" : ""}`}>
                    <input
                      type={single ? "radio" : "checkbox"}
                      name={`${g.id}`}
                      checked={checked}
                      disabled={!single && full && !checked}
                      onChange={() => toggle(g, o.id)}
                    />
                    <span className="nh-rs-opt-name">{o.name}</span>
                    <span className="nh-rs-opt-price">{Number.isFinite(o.priceCents) && Math.round(o.priceCents) !== 0 ? `${o.priceCents > 0 ? "+ " : "- "}${formatBrlFromCents(Math.abs(Math.round(o.priceCents)))}` : ""}</span>
                  </label>
                );
              })}
              {tried && errors[g.id] ? <p className="nh-rs-error" role="alert">{errors[g.id]}</p> : null}
            </fieldset>
          );
        })}

        <div className="nh-rs-field">
          <label htmlFor={noteId}>Alguma observação? <small>(opcional)</small></label>
          <textarea id={noteId} rows={2} maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: sem cebola" />
        </div>
      </div>

      <footer className="nh-rs-sheet-foot">
        <Stepper value={qty} onChange={setQty} label={item.name} min={1} />
        <button type="button" className="nh-rs-cta" onClick={submit} disabled={total === null}>
          {total === null ? "Preço a confirmar" : <>Adicionar <span>{formatBrlFromCents(total)}</span></>}
        </button>
      </footer>
    </div>
  );
}

function Stepper({ value, onChange, label, min = 0 }: { value: number; onChange: (v: number) => void; label: string; min?: number }) {
  return (
    <div className="nh-rs-stepper" role="group" aria-label={`Quantidade de ${label}`}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Diminuir ${label}`}><Line d={I.minus} size={16} /></button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(Math.min(MAX_QTY, value + 1))} disabled={value >= MAX_QTY} aria-label={`Aumentar ${label}`}><Line d={I.plus} size={16} /></button>
    </div>
  );
}

/* ───────────── carrinho e envio do pedido ───────────── */
function CartPanel({ place, menu, cart, checkout, idle }: { place: FoodPlace; menu: PlaceMenu; cart: Cart; checkout: Checkout; idle?: () => void }) {
  const uid = useId();
  const { mode, setMode, customer, setCustomer } = checkout;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<"" | "whatsapp" | "copied" | "preview">("");
  const doneRef = useRef<HTMLDivElement>(null);
  /* a confirmação aparece acima do rodapé fixo: traz para a vista */
  useEffect(() => {
    if (done) doneRef.current?.scrollIntoView({ block: "nearest", behavior: scrollBehavior() });
  }, [done]);
  const delivery = menu.delivery;
  /* Taxa suja (negativa/NaN) vira "a combinar", igual a mensagem do pedido. */
  const safeFee = safeFeeCents(delivery?.feeCents);
  const feeKnown = mode === "entrega" && safeFee !== null;
  const feeCents = feeKnown ? safeFee : 0;
  const minOrderCents = safeMinOrderCents(delivery?.minOrderCents);
  const total = cart.subtotalCents + feeCents;

  const text = buildOrderText({ placeName: place.name, lines: cart.lines, mode, subtotalCents: cart.subtotalCents, feeCents, feeKnown, customer });

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!customer.name.trim()) e.name = "Informe seu nome";
    if (mode === "entrega" && !customer.address.trim()) e.address = "Informe o endereço de entrega";
    if (menu.payments.length > 0 && !customer.payment) e.payment = "Escolha como vai pagar";
    if (isCashPayment(customer.payment) && customer.changeFor.trim()) {
      const changeCents = parseChangeForCents(customer.changeFor);
      if (changeCents === null) e.change = "Informe um valor de troco valido, ex.: 50";
      else if ((mode === "retirada" || feeKnown) && changeCents < total) e.change = `Troco para menos que o total (${formatBrlFromCents(total)})`;
    }
    if (mode === "entrega" && minOrderCents !== null && cart.subtotalCents < minOrderCents) {
      e.min = `Pedido mínimo para entrega: ${formatBrlFromCents(minOrderCents)}`;
    }
    return e;
  };

  const send = async () => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) {
      const first = Object.keys(e)[0];
      document.getElementById(`${uid}-${first}`)?.focus();
      return;
    }
    if (menu.demo) {
      setDone("preview");
      return;
    }
    /* Sem sucesso falso: popup bloqueado (window.open => null) cai para
       copiar/prévia via sendOrderMessage, nunca marca "whatsapp". O open
       roda síncrono dentro do gesto do clique (nenhum await antes dele). */
    setDone(
      await sendOrderMessage({
        href: place.whatsapp ? whatsappHref(place.whatsapp, place.name, text) : null,
        text,
        open: (href) => window.open(href, "_blank", "noopener,noreferrer"),
        copy: (value) => navigator.clipboard.writeText(value),
      }),
    );
  };

  const modes: { id: OrderMode; label: string; ok: boolean; note: string }[] = [
    {
      id: "entrega",
      label: "Entrega",
      ok: Boolean(delivery),
      note: delivery ? (safeFee === null ? "Taxa a combinar" : safeFee === 0 ? "Sem taxa" : `Taxa ${formatBrlFromCents(safeFee)}`) : "",
    },
    { id: "retirada", label: "Retirar no local", ok: menu.pickup, note: "Sem taxa" },
  ];

  if (cart.lines.length === 0) {
    return (
      <div className="nh-rs-cart-empty">
        <Line d={I.bag} size={34} />
        <p className="nh-rs-cart-empty-title">Seu pedido está vazio</p>
        <p>Escolha os itens do cardápio. Eles aparecem aqui.</p>
        {idle ? <button type="button" className="nh-rs-ghost" onClick={idle}>Ver o cardápio</button> : null}
      </div>
    );
  }

  return (
    <div className="nh-rs-cart">
      <ul className="nh-rs-lines">
        {cart.lines.map((l: ResolvedLine) => (
          <li key={l.key} className="nh-rs-line">
            <div className="nh-rs-line-info">
              <span className="nh-rs-line-name">{l.item.name}</span>
              {l.optionLabels.length ? <span className="nh-rs-line-opts">{l.optionLabels.join(", ")}</span> : null}
              {l.note ? <span className="nh-rs-line-opts">Obs.: {l.note}</span> : null}
            </div>
            <span className="nh-rs-line-total">{formatBrlFromCents(l.totalCents)}</span>
            <Stepper value={l.qty} onChange={(v) => cart.setQty(l.key, v)} label={l.item.name} />
          </li>
        ))}
      </ul>

      <fieldset className="nh-rs-modes">
        <legend>Como você quer receber?</legend>
        <div>
          {modes.filter((m) => m.ok).map((m) => (
            <label key={m.id} className={`nh-rs-mode${mode === m.id ? " is-checked" : ""}`}>
              <input type="radio" name={`${uid}-mode`} checked={mode === m.id} onChange={() => setMode(m.id)} />
              <span>{m.label}</span>
              <small>{m.note}</small>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="nh-rs-form">
        <div className="nh-rs-field">
          <label htmlFor={`${uid}-name`}>Seu nome</label>
          <input id={`${uid}-name`} type="text" autoComplete="name" value={customer.name} onChange={(e) => setCustomer({ name: e.target.value })} aria-invalid={Boolean(errors.name)} />
          {errors.name ? <p className="nh-rs-error" role="alert">{errors.name}</p> : null}
        </div>
        {mode === "entrega" ? (
          <>
            <div className="nh-rs-field">
              <label htmlFor={`${uid}-address`}>Endereço de entrega</label>
              <input id={`${uid}-address`} type="text" autoComplete="street-address" placeholder="Rua, número, bairro" value={customer.address} onChange={(e) => setCustomer({ address: e.target.value })} aria-invalid={Boolean(errors.address)} />
              {errors.address ? <p className="nh-rs-error" role="alert">{errors.address}</p> : null}
            </div>
            <div className="nh-rs-field">
              <label htmlFor={`${uid}-ref`}>Ponto de referência <small>(opcional)</small></label>
              <input id={`${uid}-ref`} type="text" value={customer.reference} onChange={(e) => setCustomer({ reference: e.target.value })} />
            </div>
          </>
        ) : null}
        {menu.payments.length > 0 ? (
          <div className="nh-rs-field">
            <label htmlFor={`${uid}-payment`}>Pagamento</label>
            <select id={`${uid}-payment`} value={customer.payment} onChange={(e) => setCustomer({ payment: e.target.value })} aria-invalid={Boolean(errors.payment)}>
              <option value="">Escolha…</option>
              {menu.payments.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            {errors.payment ? <p className="nh-rs-error" role="alert">{errors.payment}</p> : null}
          </div>
        ) : null}
        {isCashPayment(customer.payment) ? (
          <div className="nh-rs-field">
            <label htmlFor={`${uid}-change`}>Troco para quanto? <small>(opcional)</small></label>
            <input id={`${uid}-change`} type="text" inputMode="decimal" placeholder="Ex.: 50" value={customer.changeFor} onChange={(e) => setCustomer({ changeFor: e.target.value })} aria-invalid={Boolean(errors.change)} />
          {errors.change ? <p className="nh-rs-error" role="alert">{errors.change}</p> : null}
          </div>
        ) : null}
        <div className="nh-rs-field">
          <label htmlFor={`${uid}-note`}>Observações do pedido <small>(opcional)</small></label>
          <textarea id={`${uid}-note`} rows={2} maxLength={200} value={customer.note} onChange={(e) => setCustomer({ note: e.target.value })} />
        </div>
      </div>

      <dl className="nh-rs-totals">
        <div><dt>Subtotal</dt><dd>{formatBrlFromCents(cart.subtotalCents)}</dd></div>
        {mode === "entrega" ? (
          <div><dt>Entrega</dt><dd>{feeKnown ? (feeCents === 0 ? "Grátis" : formatBrlFromCents(feeCents)) : "A combinar"}</dd></div>
        ) : null}
        <div className="nh-rs-totals-sum"><dt>Total</dt><dd>{formatBrlFromCents(total)}{mode === "entrega" && !feeKnown ? " + entrega" : ""}</dd></div>
      </dl>
      {mode === "entrega" && delivery?.estimate ? <p className="nh-rs-hint">Prazo informado pelo estabelecimento: {delivery.estimate}.</p> : null}
      {done ? (
        <div className="nh-rs-done" role="status" ref={doneRef}>
          {done === "whatsapp" ? <p><strong>Pedido aberto no WhatsApp.</strong> Toque em enviar por lá para concluir.</p> : null}
          {done === "copied" ? <p><strong>Pedido copiado.</strong> Cole numa conversa com o estabelecimento{place.phone ? ` ou ligue para ${place.phone}` : ""}.</p> : null}
          {done === "preview" ? <p><strong>Mensagem do pedido:</strong></p> : null}
          {done === "preview" ? <pre>{text}</pre> : null}
          <button type="button" className="nh-rs-ghost" onClick={() => { cart.clear(); setDone(""); }}>Limpar pedido e começar outro</button>
        </div>
      ) : (
        <details className="nh-rs-preview">
          <summary>Ver a mensagem que será enviada</summary>
          <pre>{text}</pre>
        </details>
      )}

      {/* rodapé fixo: o total e a ação principal ficam sempre à vista, como na folha do item */}
      <div className="nh-rs-cart-foot">
        {/* o mínimo não tem campo para receber o foco: o aviso fica junto do botão */}
        {errors.min ? <p className="nh-rs-error" role="alert">{errors.min}</p> : null}
        <button type="button" className="nh-rs-send" onClick={send}>
          <Line d={place.whatsapp && !menu.demo ? I.whats : I.copy} size={20} />
          <span className="nh-rs-send-label">{menu.demo ? "Ver mensagem do pedido" : place.whatsapp ? "Enviar pelo WhatsApp" : "Copiar pedido"}</span>
          {/* com a taxa "a combinar" o total ainda não é final: o botão não mostra valor */}
          {mode === "entrega" && !feeKnown ? null : <span className="nh-rs-send-total">{formatBrlFromCents(total)}</span>}
        </button>
        <p className="nh-rs-hint">
          {menu.demo
            ? "Demonstração: nada é enviado."
            : place.whatsapp
              ? "Abre no WhatsApp de " + place.name + ". Valor, prazo e pagamento são combinados direto com eles."
              : "O pedido é copiado para você colar numa conversa com " + place.name + "."}
        </p>
      </div>
    </div>
  );
}

/* ───────────── cardápio ───────────── */
function MenuView({ menu, cart, onPick, query, setQuery }: { menu: PlaceMenu; cart: Cart; onPick: (item: MenuItem) => void; query: string; setQuery: (v: string) => void }) {
  const searchId = useId();
  const [active, setActive] = useState(menu.sections[0]?.id ?? "");
  const sectionsRef = useRef<HTMLDivElement>(null);

  const terms = normalizeText(query).split(/\s+/).filter(Boolean);
  const sections = useMemo(
    () =>
      menu.sections
        .map((s) => ({ ...s, items: s.items.filter((i) => terms.every((t) => normalizeText(`${i.name} ${i.description ?? ""}`).includes(t))) }))
        .filter((s) => s.items.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [menu, query],
  );

  /* a faixa de seções acompanha a rolagem */
  useEffect(() => {
    const root = sectionsRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) setActive(en.target.getAttribute("data-section") ?? "");
        });
      },
      { rootMargin: "-28% 0px -62% 0px" },
    );
    root.querySelectorAll("[data-section]").forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [sections]);

  const go = (id: string) => {
    setActive(id);
    const el = document.getElementById(`secao-${id}`);
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  return (
    <div className="nh-rs-menu">
      <form className="nh-rs-find" role="search" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor={searchId} className="nh-sr-only">Buscar no cardápio</label>
        <Line d={I.search} size={18} />
        <input id={searchId} type="search" autoComplete="off" placeholder="Buscar no cardápio" value={query} onChange={(e) => setQuery(e.target.value)} />
      </form>
      <div className="nh-rs-menubar">
        <nav className="nh-rs-chips" aria-label="Seções do cardápio">
          {/* chips da mesma lista renderizada: busca que esvazia a seção remove o chip */}
          {sections.map((s) => (
            <button key={s.id} type="button" className={active === s.id ? "is-active" : undefined} aria-current={active === s.id ? "true" : undefined} onClick={() => go(s.id)}>
              {s.title}
            </button>
          ))}
        </nav>
      </div>

      <div ref={sectionsRef}>
        {sections.length === 0 ? (
          <p className="nh-fd-empty nh-rs-noitems">Nenhum item com “{query}”. Tente outra palavra.</p>
        ) : (
          sections.map((s) => (
            <section key={s.id} id={`secao-${s.id}`} data-section={s.id} className="nh-rs-section" aria-labelledby={`h-${s.id}`}>
              <h2 id={`h-${s.id}`}>{s.title}</h2>
              <ul className="nh-rs-items">
                {s.items.map((i) => {
                  const inCart = cart.qtyByItem.get(i.id) ?? 0;
                  const priceCents = safePriceCents(i.priceCents);
                  return (
                    <li key={i.id}>
                      <button type="button" className={`nh-rs-item${inCart ? " is-in" : ""}`} onClick={() => onPick(i)} aria-label={priceCents === null ? `${i.name}, preço a confirmar` : `${i.name}, ${formatBrlFromCents(priceCents)}. Adicionar ao pedido`}>
                        <span className="nh-rs-item-text">
                          {i.tag ? <span className="nh-rs-tag">{i.tag}</span> : null}
                          <span className="nh-rs-item-name">{i.name}</span>
                          {i.description ? <span className="nh-rs-item-desc">{i.description}</span> : null}
                          <span className="nh-rs-item-price">
                            {priceCents === null ? "Preço a confirmar" : `${i.groups?.length ? "a partir de " : ""}${formatBrlFromCents(priceCents)}`}
                          </span>
                        </span>
                        {i.image ? <img className="nh-rs-item-img" src={i.image} alt="" loading="lazy" width="96" height="96" /> : null}
                        <span className="nh-rs-add" aria-hidden="true">
                          {inCart ? <b>{inCart}</b> : <Line d={I.plus} size={20} />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
    </div>
  );
}

/* ───────────── sem cardápio publicado ───────────── */
function NoMenu({ place }: { place: FoodPlace }) {
  return (
    <div className="nh-rs-nomenu">
      <span className="nh-rs-nomenu-icon" aria-hidden="true"><Line d={I.book} size={30} /></span>
      <h2>O cardápio de {place.name} ainda não está aqui</h2>
      <p>
        Enquanto isso, é só chamar o estabelecimento: peça o cardápio e faça o pedido direto, sem intermediário.
      </p>
      <div className="nh-rs-nomenu-actions">
        {place.whatsapp ? (
          <a className="nh-rs-cta" href={whatsappHref(place.whatsapp, place.name, `Olá, ${place.name}! Vi vocês no Achegue-se. Podem me enviar o cardápio?`)} target="_blank" rel="noopener noreferrer">
            <Line d={I.whats} size={18} /> Pedir o cardápio no WhatsApp
          </a>
        ) : null}
        {place.phone ? (
          <a className={place.whatsapp ? "nh-rs-ghost" : "nh-rs-cta"} href={telHref(place.phone)}>
            <Line d={I.phone} size={18} /> Ligar {place.phone}
          </a>
        ) : null}
      </div>
      <p className="nh-rs-nomenu-owner">
        É o responsável por este lugar? <Link to="/contato">Fale com a gente para publicar o cardápio aqui</Link>.
      </p>
    </div>
  );
}

/* ───────────── informações ───────────── */
function InfoView({ place, menu }: { place: FoodPlace; menu: PlaceMenu | null }) {
  const status = openStatus(place.hours);
  const attributes = menu?.attributes;
  const attributeLabels = attributes ? placeAttributeLabels(attributes) : [];
  const feeCents = safeFeeCents(menu?.delivery?.feeCents);
  const minOrderCents = safeMinOrderCents(menu?.delivery?.minOrderCents);
  return (
    <div className="nh-rs-info">
      <dl className="nh-rs-facts">
        <div><dt><Line d={I.pin} size={16} /> Endereço</dt><dd>{place.address ? `${place.address} · ${place.hoodLabel}` : place.hoodLabel}</dd></div>
        <div><dt><Line d={I.clock} size={16} /> Horário</dt><dd>{status === "aberto" ? "Aberto agora" : status === "fechado" ? "Fechado agora" : "Ainda não informado. Confirme antes de ir."}</dd></div>
        {place.phone ? <div><dt><Line d={I.phone} size={16} /> Telefone</dt><dd><a href={telHref(place.phone)}>{place.phone}</a></dd></div> : null}
        {place.instagram ? <div><dt><Line d={I.insta} size={16} /> Instagram</dt><dd><a href={instagramHref(place.instagram)} target="_blank" rel="noopener noreferrer">{place.instagram}</a></dd></div> : null}
        {menu ? (
          <>
            <div><dt><Line d={I.moto} size={16} /> Entrega</dt><dd>{menu.delivery ? `${feeCents === null ? "Taxa a combinar" : feeCents === 0 ? "Sem taxa" : `Taxa de ${formatBrlFromCents(feeCents)}`}${menu.delivery.estimate ? ` · ${menu.delivery.estimate}` : ""}${minOrderCents !== null ? ` · pedido mínimo ${formatBrlFromCents(minOrderCents)}` : ""}` : "Não faz entrega"}</dd></div>
            <div><dt><Line d={I.store} size={16} /> Retirada</dt><dd>{menu.pickup ? "Retirada no local" : "Sem retirada"}</dd></div>
            {menu.payments.length ? <div><dt><Line d={I.card} size={16} /> Pagamento</dt><dd>{menu.payments.join(", ")}</dd></div> : null}
            {attributes ? (
              <>
                <div><dt><Line d={I.store} size={16} /> Culinária</dt><dd>{[getCuisineLabel(attributes.cuisine_type), ...attributes.cuisine_subtypes].join(" · ")}</dd></div>
                <div><dt><Line d={I.card} size={16} /> Faixa de preço</dt><dd>{attributes.price_range}</dd></div>
                {attributeLabels.length ? <div><dt><Line d={I.check} size={16} /> No local</dt><dd>{attributeLabels.join(", ")}</dd></div> : null}
              </>
            ) : null}
          </>
        ) : null}
      </dl>
      <p className="nh-data-note">
        Dados verificados pela equipe Achegue-se
        {menu ? ` · cardápio conferido em ${formatDateBR(menu.updatedAt)}` : ""}. Viu algo errado? <Link to="/contato">Avise a gente</Link>.
      </p>
    </div>
  );
}

/* ───────────── aviso "adicionado" (com desfazer) ───────────── */
type Toast = { id: number; text: string; undo?: () => void };

function useToast() {
  const [toast, setToast] = useState<Toast | null>(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!toast || paused) return;
    const t = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(t);
  }, [toast, paused]);
  const show = useCallback((text: string, undo?: () => void) => setToast({ id: Date.now(), text, undo }), []);
  return { toast, show, hide: () => setToast(null), setPaused };
}

function ToastRegion({ toast, hide, setPaused }: ReturnType<typeof useToast>) {
  return (
    <div
      className="nh-rs-toast-region"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {toast ? (
        <div className="nh-rs-toast" key={toast.id}>
          <Line d={I.check} size={18} />
          <span>{toast.text}</span>
          {toast.undo ? (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                hide();
              }}
            >
              Desfazer
            </button>
          ) : null}
          <button type="button" className="nh-rs-toast-x" onClick={hide} aria-label="Fechar aviso"><Line d={I.close} size={16} /></button>
        </div>
      ) : null}
    </div>
  );
}

/** Dados estruturados (schema.org) para buscadores entenderem a página do lugar. */
function PlaceJsonLd({ place, menu, hasMenuOnline }: { place: FoodPlace; menu: PlaceMenu | null; hasMenuOnline: boolean }) {
  // Mesma URL canônica do <SEO>: placePath + origem pública (SSOT), sem
  // query/hash da visita nem origin divergente do canonical.
  const url = buildPublicAbsoluteUrl(placePath(place));
  // Categoria canônica, não a string crua da base: variante de acento/caixa
  // rebaixava padaria/bar para "Restaurant" genérico no dado estruturado.
  const category = canonicalFoodCategory(place.category);
  const data = {
    "@context": "https://schema.org",
    "@type": category === "Café e padaria" ? "Bakery" : category === "Bar e petiscos" ? "BarOrPub" : "Restaurant",
    name: place.name,
    url,
    // Culinária declarada no motor vence a inferida da categoria do portal.
    servesCuisine: menu?.attributes ? getCuisineLabel(menu.attributes.cuisine_type) : category,
    priceRange: menu?.attributes?.price_range,
    address: {
      "@type": "PostalAddress",
      streetAddress: place.address || undefined,
      addressLocality: "Salvador",
      addressRegion: "BA",
      addressCountry: "BR",
    },
    areaServed: place.hoodLabel,
    telephone: place.phone ? `+55 ${place.phone}` : undefined,
    sameAs: place.instagram ? [instagramHref(place.instagram)] : undefined,
    hasMenu: hasMenuOnline ? url : undefined,
  };
  const json = JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  // JSON-LD como filho de texto (padrão do TerritorialSEO), sem HTML injetado:
  // <, >, & e U+2028/U+2029 já escapados acima, sem HTML de usuário.
  return <script type="application/ld+json">{json}</script>;
}

/** Mede a altura do cabeçalho fixo para as barras sticky da página ficarem logo abaixo dele. */
function useStickyOffset(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    const header = document.querySelector<HTMLElement>(".nh-header");
    if (!el || !header) return;
    const update = () => {
      const top = parseFloat(getComputedStyle(header).top) || 0;
      el.style.setProperty("--nh-rs-top", `${Math.round(header.offsetHeight + top)}px`);
    };
    // primeiro tick após layout
    const raf = requestAnimationFrame(update);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(header);
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [ref]);
}

/* ───────────── página ───────────── */
function RestaurantView({ place }: { place: FoodPlace }) {
  const [menu, setMenu] = useState<PlaceMenu | null>(() => getMenu(place));
  const cart = useCart(place.id, menu);
  const [tab, setTab] = useState<"cardapio" | "info">("cardapio");
  const [sheetItem, setSheetItem] = useState<MenuItem | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const cartDialog = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLElement>(null);
  const tabId = useId();
  useStickyOffset(bodyRef);

  const [mode, setMode] = useState<OrderMode>(menu?.delivery ? "entrega" : "retirada");
  const [customer, setCustomerState] = useState<Customer>(EMPTY_CUSTOMER);
  const setCustomer = useCallback((patch: Partial<Customer>) => setCustomerState((c) => ({ ...c, ...patch })), []);
  const checkout: Checkout = { mode, setMode, customer, setCustomer };

  /* Cardápio do motor (quando ativado e vinculado) substitui a fonte local. */
  useEffect(() => {
    let alive = true;
    loadEngineMenu(place.id).then((engineMenu) => {
      if (!alive || !engineMenu) return;
      setMenu(engineMenu);
      if (engineMenu.delivery) setMode("entrega");
    });
    return () => {
      alive = false;
    };
  }, [place.id]);

  /* bottom sheet do carrinho (celular) */
  useEffect(() => {
    const dialog = cartDialog.current;
    if (!dialog) return;
    if (cartOpen && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    }
    if (!cartOpen && dialog.open) dialog.close();
  }, [cartOpen]);

  const toaster = useToast();
  const announceAdd = (item: MenuItem, picks: Picks, qty: number, note: string) => {
    const key = lineKey(item.id, picks, note.trim().slice(0, 140));
    toaster.show(`${qty > 1 ? `${qty}x ` : ""}${item.name} no pedido`, () => cart.bump(key, -qty));
  };
  const addToCart = (item: MenuItem, picks: Picks, qty: number, note: string) => {
    cart.add(item.id, picks, qty, note);
    setSheetItem(null);
    announceAdd(item, picks, qty, note);
  };
  const pick = (item: MenuItem) => {
    if (item.groups?.length) {
      setSheetItem(item);
    } else {
      cart.add(item.id, {}, 1, "");
      announceAdd(item, {}, 1, "");
    }
  };

  /* abas com setas (padrão ARIA de abas) */
  const tabs = ["cardapio", "info"] as const;
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = tabs.indexOf(tab);
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setTab(tabs[next]);
    document.getElementById(`${tabId}-${tabs[next]}`)?.focus();
  };

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${place.name} · Achegue-se`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      /* compartilhamento cancelado */
    }
  };

  const delivery = menu?.delivery ?? null;
  const feeCents = safeFeeCents(delivery?.feeCents);
  const minOrderCents = safeMinOrderCents(delivery?.minOrderCents);
  const facts: { icon: string; label: string }[] = [];
  if (menu) {
    facts.push({ icon: I.moto, label: delivery ? (feeCents === null ? "Entrega · taxa a combinar" : feeCents === 0 ? "Entrega grátis" : `Entrega ${formatBrlFromCents(feeCents)}`) : "Sem entrega" });
    if (menu.pickup) facts.push({ icon: I.store, label: "Retirada no local" });
    if (minOrderCents !== null) facts.push({ icon: I.bag, label: `Mínimo ${formatBrlFromCents(minOrderCents)}` });
    if (delivery?.estimate) facts.push({ icon: I.clock, label: delivery.estimate });
  }

  return (
    <>
      {/* Canonical = placePath (SSOT do slug), sem query/hash da visita. */}
      <SEO
        title={`${place.name} · Gastronomia · ${COMMUNITY_SHORT}`}
        description={`${place.category} em ${place.hoodLabel}, no ${COMMUNITY_SHORT}.${place.address ? ` ${place.address}.` : ""} Veja cardápio, horários e contato.`}
        url={placePath(place)}
      />
      <section className="nh-rs-hero" aria-labelledby="nh-rs-title">
        <div className="nh-rs-hero-bg" aria-hidden="true">
          <img src={foodCover(place.category)} alt="" width="640" height="480" decoding="async" />
        </div>
        <div className="nh-container">
          <Link to={areaPath("gastronomia")} className="nh-rs-back">
            <Line d={I.back} size={16} /> Gastronomia
          </Link>
          <nav className="nh-area-crumbs nh-rs-crumbs" aria-label="Caminho">
            <Link to={NORDESTE_HOME}>Início</Link>
            <span aria-hidden="true">/</span>
            <Link to={areaPath("gastronomia")}>Gastronomia</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{place.name}</span>
          </nav>

          <div className="nh-rs-head">
            <span className="nh-rs-logo" aria-hidden="true"><KindIcon category={place.category} size={40} /></span>
            <div className="nh-rs-head-text">
              <p className="nh-rs-kicker">{menu?.attributes ? getCuisineLabel(menu.attributes.cuisine_type) : foodKind(place.category).short} · {place.hoodLabel}</p>
              <h1 id="nh-rs-title">{place.name}</h1>
              <div className="nh-rs-badges">
                <OpenBadge place={place} />
                {menu ? <span className="nh-fd-badge nh-fd-badge--menu"><Line d={I.book} size={14} />Cardápio online</span> : null}
                {place.whatsapp ? <span className="nh-fd-badge nh-fd-badge--dark"><Line d={I.whats} size={14} />Pede no WhatsApp</span> : null}
                {menu?.demo ? <span className="nh-fd-badge nh-fd-badge--demo" title="Dados fictícios. Só aparece em desenvolvimento.">Demonstração</span> : null}
              </div>
            </div>
          </div>

          {facts.length ? (
            <ul className="nh-rs-facts-row" aria-label="Entrega e retirada">
              {facts.map((f) => (
                <li key={f.label}><Line d={f.icon} size={16} />{f.label}</li>
              ))}
            </ul>
          ) : null}

          {/* data-count: ações visíveis no celular (o Instagram fica na aba Informações) */}
          <div className="nh-rs-quick" data-count={3 + (place.whatsapp ? 1 : 0) + (place.phone ? 1 : 0)}>
            <SaveButton place={place} className="nh-rs-qbtn nh-rs-save" withLabel />
            {place.whatsapp ? (
              <a className="nh-rs-qbtn" href={whatsappHref(place.whatsapp, place.name)} target="_blank" rel="noopener noreferrer"><Line d={I.whats} size={18} />WhatsApp</a>
            ) : null}
            {place.phone ? <a className="nh-rs-qbtn" href={telHref(place.phone)}><Line d={I.phone} size={18} />Ligar</a> : null}
            <a className="nh-rs-qbtn nh-rs-qbtn--maps" href={mapsHref(place)} target="_blank" rel="noopener noreferrer"><Line d={I.pin} size={18} />Como chegar</a>
            {place.instagram ? <a className="nh-rs-qbtn nh-rs-qbtn--extra" href={instagramHref(place.instagram)} target="_blank" rel="noopener noreferrer"><Line d={I.insta} size={18} />Instagram</a> : null}
            <button type="button" className="nh-rs-qbtn nh-rs-qbtn--share" onClick={share}><Line d={I.share} size={18} />{copied ? "Link copiado" : "Compartilhar"}</button>
          </div>
        </div>
      </section>

      <section className="nh-rs-body" ref={bodyRef} aria-label={`Cardápio e informações de ${place.name}`}>
        <div className="nh-container nh-rs-layout">
          <div className="nh-rs-main">
            <div className="nh-rs-tabs" role="tablist" aria-label="Seções da página">
              <button type="button" role="tab" id={`${tabId}-cardapio`} aria-selected={tab === "cardapio"} tabIndex={tab === "cardapio" ? 0 : -1} aria-controls={`${tabId}-panel`} onClick={() => setTab("cardapio")} onKeyDown={onTabKey}>Cardápio</button>
              <button type="button" role="tab" id={`${tabId}-info`} aria-selected={tab === "info"} tabIndex={tab === "info" ? 0 : -1} aria-controls={`${tabId}-panel`} onClick={() => setTab("info")} onKeyDown={onTabKey}>Informações</button>
            </div>
            <div id={`${tabId}-panel`} role="tabpanel" aria-labelledby={`${tabId}-${tab}`} tabIndex={0} className="nh-rs-panel">
              {tab === "info" ? <InfoView place={place} menu={menu} /> : menu ? <MenuView menu={menu} cart={cart} onPick={pick} query={query} setQuery={setQuery} /> : <NoMenu place={place} />}
            </div>
          </div>

          {menu ? (
            <aside className="nh-rs-aside" aria-label="Seu pedido">
              <div className="nh-rs-aside-card">
                <h2><Line d={I.bag} size={20} /> Seu pedido {cart.count ? <span className="nh-rs-count">{cart.count}</span> : null}</h2>
                <CartPanel place={place} menu={menu} cart={cart} checkout={checkout} />
              </div>
            </aside>
          ) : null}
        </div>
      </section>

      {menu && cart.count > 0 ? (
        <button type="button" className="nh-rs-bar" onClick={() => setCartOpen(true)}>
          <span className="nh-rs-bar-count">{cart.count}</span>
          <span className="nh-rs-bar-label">Ver pedido</span>
          <span className="nh-rs-bar-total">{formatBrlFromCents(cart.subtotalCents)}</span>
        </button>
      ) : null}

      {menu ? (
        <dialog
          ref={cartDialog}
          className="nh-rs-sheet nh-rs-cart-sheet"
          aria-labelledby="nh-rs-cart-title"
          onClose={() => setCartOpen(false)}
          onClick={(e) => {
            if (e.target === cartDialog.current) setCartOpen(false);
          }}
        >
          {cartOpen ? (
            <div className="nh-rs-sheet-inner">
              <SheetGrabber onClose={() => setCartOpen(false)} />
              <header className="nh-rs-sheet-head">
                <h2 id="nh-rs-cart-title">Seu pedido</h2>
                <button type="button" className="nh-fd-close" onClick={() => setCartOpen(false)} aria-label="Fechar pedido"><Line d={I.close} /></button>
              </header>
              <CartPanel place={place} menu={menu} cart={cart} checkout={checkout} idle={() => setCartOpen(false)} />
            </div>
          ) : null}
        </dialog>
      ) : null}

      {menu ? <ItemSheet item={sheetItem} onClose={() => setSheetItem(null)} onAdd={addToCart} /> : null}
      <ToastRegion {...toaster} />
      {menu?.demo ? null : <PlaceJsonLd place={place} menu={menu} hasMenuOnline={Boolean(menu)} />}
    </>
  );
}

export default function NordesteRestaurantPage() {
  const { slug } = useParams();
  const place = slug ? findPlaceBySlug(slug) : null;
  // Slug inexistente (incl. reservados favoritos/pedidos, sem tela) é 404
  // honesto noindex, nunca redirect silencioso p/ /gastronomia (soft-404).
  if (!place) return <NotFound />;
  return (
    <NordesteShell current="gastronomia" crumb={place.name}>
      <SEO
        title={`${place.name} · Gastronomia · ${COMMUNITY_SHORT}`}
        description={`Onde fica e como falar com ${place.name}, em ${place.hoodLabel}.`}
        url={placePath(place)}
      />
      <RestaurantView key={place.id} place={place} />
    </NordesteShell>
  );
}

