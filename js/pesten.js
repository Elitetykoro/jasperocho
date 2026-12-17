const pestSuits = ["♥","♠","♦","♣"];
const pestRanks = ["2","3","4","5","6","7","8","9","10","B","V","H","A","Joker"];
const pestOrders = new Map();
const pestKey = p => "hand:" + p.gid + ":" + S.me;

function pestHand(p, sort) {
  const key = pestKey(p);
  let ids = pestOrders.get(key);
  if (!ids) {
    try { ids = JSON.parse(localStorage.getItem(key)); } catch {}
    if (!Array.isArray(ids)) ids = [];
  }
  const cards = new Map(p.hand.map(c => [c.id,c]));
  const hand = [];
  for (const id of ids) if (cards.has(id)) { hand.push(cards.get(id)); cards.delete(id); }
  hand.push(...cards.values());
  if (sort) {
    const suit = c => c.s ? pestSuits.indexOf(c.s) : 4;
    hand.sort((a,b) => {
      const s = suit(a) - suit(b), r = pestRanks.indexOf(a.r) - pestRanks.indexOf(b.r);
      return sort === "suit" ? s || r : r || s;
    });
  }
  savePestOrder(p,hand);
  return hand;
}
function savePestOrder(p,hand) {
  const ids = hand.map(c => c.id), key = pestKey(p);
  pestOrders.set(key, ids);
  try { localStorage.setItem(key,JSON.stringify(ids)); } catch {}
}
function refreshPestHand() {
  $("#pTable").dataset.key = "";
  renderPesten();
}
let pestDrag, pestBlockClick = false;
$("#gBody").addEventListener("pointerdown", e => {
  if (!e.isPrimary || e.button !== 0) return;
  pestBlockClick = false;
  const el = e.target.closest(".pHand [data-pcard]");
  if (!el) return;
  el.setPointerCapture(e.pointerId);
  pestDrag = { el, pointer:e.pointerId, x:e.clientX, y:e.clientY, gid:S.data.play.gid };
});
document.addEventListener("pointermove", e => {
  const d = pestDrag;
  if (!d || e.pointerId !== d.pointer) return;
  const x = e.clientX-d.x, y = e.clientY-d.y;
  if (!d.active && Math.hypot(x,y) < 8) return;
  d.active = true;
  d.el.classList.add("pMoving");
  d.el.style.transform = "translate("+x+"px,"+y+"px) rotate(4deg)";
  d.target?.classList.remove("pDrop");
  d.target = document.elementFromPoint(e.clientX,e.clientY)?.closest(".pHand [data-pcard]");
  d.target?.classList.add("pDrop");
});
function endPestDrag(e) {
  const d = pestDrag;
  if (!d || e.pointerId !== d.pointer) return;
  pestDrag = null;
  if (!d.active) return;
  pestBlockClick = true;
  d.el.classList.remove("pMoving");
  d.el.style.transform = "";
  d.target?.classList.remove("pDrop");
  const p = S.data?.play;
  if (e.type !== "pointerup" || !d.target || p?.gid !== d.gid || !$("#pTable")) return;
  const hand = pestHand(p);
  const from = hand.findIndex(c => c.id === d.el.dataset.pcard);
  const to = hand.findIndex(c => c.id === d.target.dataset.pcard);
  if (from < 0 || to < 0) return;
  hand.splice(to,0,hand.splice(from,1)[0]);
  savePestOrder(p,hand);
  refreshPestHand();
}
document.addEventListener("pointerup",endPestDrag);
document.addEventListener("pointercancel",endPestDrag);
const pestRules = `Iedereen krijgt zeven kaarten. Leg dezelfde kleur of waarde, of pak één kaart en geef de beurt door. Je mag met elke kaart eindigen.
<ul><li>2 en joker • pak 2 of 5. Stapel ze om door te geven.</li><li>Na het pakken op een joker leg je direct een kaart naar keuze.</li><li>7 • nog een keer. 8 • sla iemand over.</li><li>Aas • keer de richting om.</li><li>Boer • kies een kleur. Bij een straf mag je geen boer spelen.</li></ul>`;
const palaceRules = `Drie kaarten dicht, drie open en drie in de hand. Voor de start mag je open kaarten met je hand ruilen.
<ul><li>Leg even hoog of hoger. Gelijke waarden mogen samen. Anders pak je de stapel en is je beurt voorbij.</li><li>2 mag altijd en begint opnieuw. Op een 7 moet je 7 of lager.</li><li>10 mag altijd. Bij een 10 of vier gelijke waarden op rij gaat de stapel weg en speel je nog eens.</li><li>Je vult je hand aan tot drie zolang er kaarten zijn. Speel daarna je hand leeg, dan de open kaarten en tot slot de dichte kaarten blind.</li><li>Past een blinde kaart niet? Pak de hele stapel inclusief die kaart. Wie alles kwijt is wint.</li></ul>`;
function pestSettings(target) {
  let size = 2, palace = false;
  function show() {
    const sizes = target ? [2] : palace ? [2,3,4,5] : [2,3,4,5,6];
    openSheet(`<div class="modal pestModal"><div class="sheet-title">Pesten</div>
      <div class="seg"><button data-mode="classic" class="${palace ? "" : "on"}">Klassiek</button><button data-mode="palace" class="${palace ? "on" : ""}">Zweeds Pesten</button></div>
      <div class="hint">${palace ? palaceRules : pestRules}</div>
      <div class="set-l">Spelers</div><div class="seg">${sizes.map(n => `<button data-size="${n}" class="${n === size ? "on" : ""}">${n}</button>`).join("")}</div>
      <button class="btn" id="pStart">Spel maken</button></div>`, "center");
    $("#sheet").onclick = async e => {
      if (e.target === $("#sheet")) return closeSheet();
      if (e.target.dataset.mode) {
        palace = e.target.dataset.mode === "palace";
        if (palace) size = Math.min(5,size);
        return show();
      }
      if (e.target.dataset.size) {
        size = +e.target.dataset.size;
        $("#sheet [data-size].on").classList.remove("on");
        e.target.classList.add("on");
      }
      if (e.target.id === "pStart") {
        closeSheet();
        const r = await api("game/create", { type:"pesten", size, target, palace });
        if (r.ok) { await poll(); setTab("games"); }
      }
    };
  }
  show();
}

function pestFace(c) {
  if (!c) return '<span class="pBlank">Leeg</span>';
  if (c.r === "Joker") return `<span class="pface pJoker ${c.id === "J1" ? "pred" : ""}" aria-label="Joker"><b>JOKER</b><i>🃏</i><b>JOKER</b></span>`;
  return `<span class="pface ${["♥","♦"].includes(c.s) ? "pred" : ""}"><b>${c.r}</b><strong>${c.s}</strong></span>`;
}
let pestSwap = null;
function renderPesten() {
  const p = S.data.play, done = p.status === "done", mine = p.turn === S.me;
  const swapping = p.setup && !p.ready.includes(S.me);
  const blind = p.palace && !p.hand.length && !p.open.length;
  const canDraw = mine && !done && !p.free && (!p.palace || (p.pile && !blind));
  if (!$("#pTable")) {
    resetTable();
    pestSwap = null;
    $("#gBody").innerHTML = `<div class="gtop"><button class="round" id="pMin" aria-label="Minimaliseren">‹</button><b>${p.palace ? "Zweeds Pesten" : "Pesten"}</b><button class="round" id="pHelp" aria-label="Spelregels">?</button></div><div id="pTable"></div>`;
  }
  const {now,...state} = p;
  const key = JSON.stringify([state,pestSwap]);
  if ($("#pTable").dataset.key === key) return;
  $("#pTable").dataset.key = key;
  const last = p.last;
  const label = done ? esc(nick(p.winner)) + " wint!" :
    p.setup ? swapping ? pestSwap ? "Kies een open kaart om te ruilen" : "Tik op een handkaart om te ruilen" : "Wachten op de andere spelers…" :
    !mine ? esc(nick(p.turn)) + " is aan de beurt" :
    p.free ? "Leg nu een kaart naar keuze" : blind ? "Kies een gesloten kaart" :
    !p.hand.length ? "Speel een open kaart" : "Jij bent aan de beurt";
  const suit = ({ "♥":"Harten", "♦":"Ruiten", "♠":"Schoppen", "♣":"Klaveren" })[p.suit];
  const cards = pestHand(p);
  $("#pTable").innerHTML = `
    <div class="pSeats">${p.order.map(o => `<div class="${o.id === p.turn && !done && !p.setup ? "active" : ""}">${avatar(player(o.id),32)}<section><span>${esc(nick(o.id))}</span> <b>${o.count}</b>${p.setup && p.ready.includes(o.id) ? " ✓" : ""}${p.palace ? `<br><small>${o.open.map(c=>c.r+c.s).join(" ")} · ${o.hidden} dicht</small>` : ""}</section></div>`).join("")}</div>
    <small>${last ? esc(nick(last.pid)) + (last.card ? " speelde " + (last.amount > 1 ? last.amount + "× " : "") + last.card.r + last.card.s + (last.burned ? " · stapel weg" : "") : " pakte " + last.taken + (last.failed ? " na " + last.failed.r + last.failed.s : "")) : p.palace ? p.ready.length + "/" + p.order.length + " klaar" : "52 kaarten en 2 jokers"}</small>
    ${p.setup ? "" : `<div class="pCenter">${p.palace ? `<span class="pBack">${p.deck}</span>` : `<button class="pBack" data-pdraw ${canDraw ? "" : "disabled"}>+${p.pending || 1}</button>`}${pestFace(p.top)}</div>
    <div>${p.palace ? "Stapel · " + p.pile : (p.dir === 1 ? "↻ " : "↺ ") + (suit ? suit + " " + p.suit : p.free ? "Vrije keuze" : "Joker")}</div>`}
    <b>${label}</b>
    ${done ? '<button class="btn" id="pClose">Sluiten</button>' : swapping ? '<button class="btn" id="pReady">Klaar</button>' : canDraw ? `<button class="btn ghost" data-pdraw>${p.palace ? "Pak de stapel" : "Pak " + (p.pending || 1) + (p.pending ? " kaarten" : " kaart")}</button>` : ""}
    ${p.palace && !done ? `<small>Op tafel · ${p.hidden} dicht</small><div class="pOpen">${p.open.map(c=>`<button data-open="${c.id}" ${swapping || p.playable.includes(c.id) ? "" : "disabled"}>${pestFace(c)}</button>`).join("")}
    ${!p.open.length ? Array.from({length:p.hidden},(_,i)=>`<button data-blind="${i}" ${mine && blind ? "" : "disabled"}><span class="pBack">?</span></button>`).join("") : ""}</div>` : ""}
    ${cards.length ? `<div class="pTools"><button data-sort="suit">Suit</button><button data-sort="rank">Rank</button><small>Sleep om te ordenen</small></div>` : ""}
    <div class="pHand">${cards.map(c => `<button data-pcard="${c.id}" class="${pestSwap === c.id ? "chosen" : swapping || p.playable.includes(c.id) ? "" : "dim"}">${pestFace(c)}</button>`).join("")}</div>`;
}
$("#gBody").addEventListener("click", async e => {
  const p = S.data?.play;
  if (p?.type !== "pesten" || S.busy) return;
  if (pestBlockClick && e.detail) return;
  const sort = e.target.closest("[data-sort]")?.dataset.sort;
  if (sort) { pestHand(p,sort); return refreshPestHand(); }
  if (e.target.closest("#pMin")) { S.gameHidden = true; return renderGame(); }
  if (e.target.closest("#pHelp")) return openSheet(`<div class="modal pestModal"><b>${p.palace ? "Zweeds Pesten" : "Pesten"}</b><div class="hint">${p.palace ? palaceRules : pestRules}</div><button class="btn" onclick="closeSheet()">Terug</button></div>`, "center");
  if (e.target.closest("#pClose")) { await api("pesten/close", { gid:p.gid }); pestOrders.delete(pestKey(p)); try { localStorage.removeItem(pestKey(p)); } catch {} return poll(); }
  async function send(action) {
    if (S.busy || S.data.play?.gid !== p.gid) return;
    S.busy = true;
    const r = await api("pesten/act", { gid:p.gid, ...action });
    S.busy = false;
    if (r.play) applyPlay(r.play); else poll();
  }
  if (e.target.closest("[data-pdraw]")) return send({ type:"draw" });
  const cardId = e.target.closest("[data-pcard]")?.dataset.pcard;
  const openId = e.target.closest("[data-open]")?.dataset.open;
  if (p.setup) {
    if (p.ready.includes(S.me)) return;
    if (e.target.closest("#pReady")) { pestSwap = null; return send({type:"ready"}); }
    if (cardId) { pestSwap = pestSwap === cardId ? null : cardId; return refreshPestHand(); }
    if (openId && pestSwap) {
      const chosen = pestSwap;
      pestSwap = null;
      return send({type:"swap",cardId:chosen,openId});
    }
    return;
  }
  const slot = e.target.closest("[data-blind]")?.dataset.blind;
  if (slot !== undefined) return send({type:"play",slot:+slot});
  if (p.palace) {
    const id = openId || cardId;
    if (!p.playable.includes(id)) return;
    const source = openId ? p.open : p.hand;
    const rank = source.find(c => c.id === id).r;
    const count = source.filter(c => c.r === rank).length;
    if (count === 1) return send({type:"play",cardId:id});
    openSheet(`<div class="modal pestModal"><b>Hoeveel kaarten leg je?</b><div class="seg"><button data-group="one">1 × ${rank}</button><button data-group="all">${count} × ${rank}</button></div></div>`, "center");
    $("#sheet").onclick = ev => {
      if (ev.target === $("#sheet")) return closeSheet();
      if (!ev.target.dataset.group) return;
      closeSheet();
      send({type:"play",cardId:id,group:ev.target.dataset.group === "all"});
    };
    return;
  }
  if (!p.playable.includes(cardId)) return;
  const action = { type:"play", cardId };
  if (p.hand.find(c => c.id === cardId).r !== "B") return send(action);
  openSheet(`<div class="modal pestModal"><b>Kies een kleur</b><div class="seg">${pestSuits.map(s => `<button style="font-size:30px" data-suit="${s}">${s}</button>`).join("")}</div></div>`, "center");
  $("#sheet").onclick = ev => {
    if (ev.target === $("#sheet")) return closeSheet();
    const suit = ev.target.dataset.suit;
    if (suit) { closeSheet(); send({ ...action, suit }); }
  };
});
