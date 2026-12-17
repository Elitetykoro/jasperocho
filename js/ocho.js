/* ================= OCHO ================= */
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const CN = { skip: "Skip", reverse: "Reverse", draw2: "Draw Two", draw4: "Draw Four", xray: "XRay", shield: "Shield", deadred: "Dead Red", ghost: "Ghost", thief: "Thief", poison: "Poison" };
const SYM = { skip: "\u2298", reverse: "\u21C4", draw2: "+2", draw4: "+4", xray: "X-Ray", shield: "Shield", deadred: "Dead Red", ghost: "Ghost", thief: "Thief", poison: "Poison" };
const CHAOS = ["deadred", "ghost", "thief", "poison"];
const isWildFolder = c => c.c === "wild" || CHAOS.includes(c.k);
const cardSrc = c => `/games/Ocho/${isWildFolder(c) ? "Wild" : cap(c.c)}/${encodeURIComponent(CN[c.k] || c.k)}.png`;
const kleur = c => ({ red:"Rood", blue:"Blauw", green:"Groen", yellow:"Geel", wild:"Joker" })[c] || c;
const cardName = c => (isWildFolder(c) ? "" : kleur(c.c) + " ") + ({ skip:"Overslaan", reverse:"Omkeren", draw2:"+2", draw4:"+4", shield:"Schild" }[c.k] || CN[c.k] || c.k);
const cardHtml = (c, cls = "", attrs = "") => `<div class="card c-${c.c} ${cls}" ${attrs}>${S.bgSrc ? `<img class="cbg" src="${S.bgSrc}" alt="">` : ""}<div class="face"><span class="${String(SYM[c.k] || c.k).length > 2 ? "w" : ""}">${SYM[c.k] || c.k}</span></div><img class="art" src="${cardSrc(c)}" alt="" onload="this.parentNode.classList.add('ok')" onerror="cardErr(this)"></div>`;

function lastText(l) {
  if (!l) return "";
  const n = nick(l.pid);
  if (l.type === "play") return `${n} speelde ${cardName(l.card)}` + (l.card.c === "wild" && l.color ? ` \u2192 kleur is nu ${kleur(l.color)}` : "");
  if (l.type === "timeout") return `${n} was te laat en pakte ${l.n}`;
  return `${n} pakte ${l.n} kaart${l.n > 1 ? "en" : ""}`;
}

// Cards someone had to take because of the last move ("Sam takes 6"), shown under the table text.
const drawText = p => (p.draws && p.last && p.last.type === "play" && p.draws.seq > p.last.seq ? " \u00b7 " + p.draws.items.map(i => `${nick(i.pid)} pakt ${i.n}`).join(", ") : "");
const tmHtml = on => `<div class="tm ${on ? "" : "off"}">${on ? '<i class="tbar"></i>' : ""}</div>`;
const backHtml = () => `<div class="card back ${S.bgSrc ? "ok" : ""}">${S.bgSrc ? `<img class="cbg" src="${S.bgSrc}" alt="">` : ""}<span>Ocho</span></div>`;
// Opponent hands: held like real cards. Side players hold a whole fan that leans towards the middle (SIDE_LEAN: 0 = straight like yours, 1 = fully sideways);
// the player opposite holds it straight, hanging from the top edge so only the lower half shows. Revealed (X-Ray) cards sit face-up inside that hand.
const SIDE_LEAN = .6, FAN_R = 150;
const seatAngle = (j, n) => Math.PI / 2 + j * 2 * Math.PI / n;
function seatRot(a) { // degrees, clockwise; 0 = like my own hand, +-180 = directly opposite
  let t = (a - Math.PI / 2) * 180 / Math.PI; t = ((t + 180) % 360 + 360) % 360 - 180;
  const sm = Math.max(0, Math.min(1, (Math.abs(t) - 100) / 80));
  return t * (SIDE_LEAN + (1 - SIDE_LEAN) * sm * sm * (3 - 2 * sm));
}
function fanHtml(o, mode, rot, sc, rvs) {
  const m = Math.min(o.count, 14), step = m > 1 ? Math.min(mode === "opp" ? 5.5 : 7, 54 / (m - 1)) : 0, at = new Map(), seed = [...o.id].reduce((x, ch) => x + ch.charCodeAt(0), 0);
  rvs.slice(0, m).forEach((c, k) => at.set(Math.min(m - 1, Math.floor((k + .5) * m / Math.min(rvs.length, m))), c));
  const cards = Array.from({ length: m }, (_, i) => {
    const rv = at.get(i), n = rv ? rv.id : seed * 7 + i * 13, jit = ((n * 13) % 7 - 3) * .45, dy = (n * 7) % 5 - 2; // a little hand-held wobble
    const phi = (i - (m - 1) / 2) * step + jit;
    const css = mode === "opp"
      ? `top:${-64 + dy + (rv ? 34 : 0)}px;transform-origin:32px ${64 - FAN_R}px;transform:rotate(${(-phi).toFixed(2)}deg)`
      : `top:${-142 + dy}px;transform-origin:32px ${128 + FAN_R}px;transform:rotate(${phi.toFixed(2)}deg)`;
    return `<div class="fc${rv ? " rv" : ""}" style="left:-32px;${css};z-index:${rv ? 30 : i}">${rv ? cardHtml(rv) : backHtml()}</div>`;
  }).join("");
  return mode === "opp" ? `<div class="fan" style="transform:scale(${sc})">${cards}</div>` : `<div class="fan" style="transform:rotate(${rot.toFixed(1)}deg) scale(${sc})">${cards}</div>`;
}
// Teammate (2v2 / 2v2v2, the one sitting opposite): their whole hand, face-up, in a small overlapped row (two rows once they hold more than 10 cards).
// Sizes/positions are set inline so the hand can never collapse to zero height.
const mateH = n => (n > 10 ? 100 : 64);
function mateHtml(hand) {
  const m = hand.length, two = m > 10, per = two ? Math.ceil(m / 2) : m, st = per > 1 ? Math.min(26, 230 / (per - 1)) : 0;
  return `<div class="mrow" style="position:relative;margin:0 auto;width:${32 + Math.max(0, per - 1) * st}px;height:${mateH(m)}px">${hand.map((c, i) => {
    const r = two && i >= per ? 1 : 0, k = r ? i - per : i;
    return `<div class="mc" style="position:absolute;top:${r * 36}px;left:${k * st}px">${cardHtml(c, "sm")}</div>`;
  }).join("")}</div>`;
}
const RC = ["green", "yellow", "red", "blue"];
function sceneInner(ids, winners, left) {
  const n = ids.length, W = [].concat(winners), isW = id => W.includes(id);
  return `<div class="won">${W.map(w => esc(nick(w))).join(" &amp; ")} wint!</div><div class="fanres">${ids.map((id, i) => `<div class="rc ${isW(id) ? "win" : "c-" + RC[i % 4]}" style="--r:${((i - (n - 1) / 2) * 7).toFixed(1)}deg"><b>${esc(nick(id))}</b>${avatar(player(id), 44)}${left ? `<em>${isW(id) ? "0" : "-" + (left[id] ?? "?")}</em>` : ""}${isW(id) ? '<u class="medal">&#9733;</u>' : ""}</div>`).join("")}</div>`;
}
function endHtml(p) {
  const W = p.winners || [p.winner], ids = [...W, ...p.order.map(o => o.id).filter(id => !W.includes(id))];
  if (S.endStage === 0) return `<div class="endwrap" data-next="1">${sceneInner(ids, W, Object.fromEntries(p.order.map(o => [o.id, o.count])))}<small>Tik om verder te gaan</small></div>`;
  return `<div class="gover"><div class="modal res"><button class="xclose" id="gClose" aria-label="Sluiten"><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg></button><div class="rtitle">${W.map(w => esc(nick(w))).join(" &amp; ")} wint</div><div class="rrow">${ids.map(id => p.order.find(o => o.id === id)).map(o => `<div class="rp ${W.includes(o.id) ? "w" : ""}">${avatar(player(o.id), 64, W.includes(o.id) ? "ring" : "")}<b>${player(o.id)?.wins ?? 0}</b><span>WINS</span></div>`).join("")}</div></div></div>`;
}

/* ---- table: the shell is built once, then everything is updated in place (no innerHTML rebuilds = no flicker/lag) ---- */
const gshell = () => `<div class="gtop"><button class="round" id="gMin" aria-label="Minimaliseren">&#8249;</button><b id="gTitle"></b><small class="ver">versie 15</small><button class="round" id="gChatBtn" aria-label="Chat"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4V5Z"/></svg></button><span class="gdir" id="gDir" title="Richting"></span></div>
<div class="stage" id="stage"><div id="seats"></div><div class="center"><div class="pend" id="pend">+2</div><div class="piles"><button class="pile" id="drawPile" aria-label="Kaart pakken">${backHtml()}</button><div class="pilebox" id="pilebox"></div></div><div class="ctag" id="ctag" hidden></div><div class="status" id="status"></div><div class="gline" id="gline"></div></div></div>
<div class="mine-area"><div class="hand" id="hand"></div><div class="me" id="me"><div class="tmw"></div><div class="avw"></div><span class="mn"></span></div></div>
<div id="govs"></div>`;
function resetTable() { $("#gBody").innerHTML = ""; S.hEls = new Map(); S.pEls = new Map(); S.sEls = new Map(); S.opt = null; S.myFlown = null; S.handInit = false; S.wasMine = false; }

// Played cards land with a small, fixed (per card) offset + tilt so the pile looks real and the animation target is exact.
const slot = id => ({ rot: ((id * 37) % 23) - 11, dx: ((id * 17) % 15) - 7, dy: ((id * 29) % 15) - 7 });
function pileTarget(id) { const r = $("#pilebox").getBoundingClientRect(), s = slot(id); return { left: r.left + s.dx, top: r.top + s.dy, width: r.width, height: r.height }; }

// Everyone sits on an even ring: you are at the bottom, the others are spread clockwise at equal angles.
function seatXY(j, n, rx) { const a = seatAngle(j, n); return [rx * Math.cos(a), 37 * Math.sin(a)]; }
function updSeats(p, opps, live) {
  const k = opps.length, n = k + 1, W = Math.min(innerWidth, 520), rx = Math.max(0, W / 2 - 40), sc = k >= 5 ? .42 : k === 4 ? .5 : .55, osc = k >= 5 ? .6 : .7;
  const host = $("#seats"), keep = new Set();
  opps.forEach((o, i) => {
    keep.add(o.id);
    let el = S.sEls.get(o.id);
    if (!el) {
      el = document.createElement("div"); el.className = "seat"; el.dataset.pid = o.id;
      el.innerHTML = `<div class="fanw"></div><div class="tmw"></div><div class="avw"><span class="avs"></span><span class="cnt"></span><i class="psn" hidden></i></div><span class="nm2"></span>`;
      host.appendChild(el); S.sEls.set(o.id, el);
    }
    // isMate = any teammate (shown as "(team)", tap the seat to see their hand). solo = the only teammate (2v2 / 2v2v2): his whole hand sits face-up in a row at the top.
    const mates = p.mates || [], isMate = mates.includes(o.id), solo = isMate && mates.length === 1;
    const rot = seatRot(seatAngle(i + 1, n)), mode = solo ? "mate" : Math.abs(rot) >= 165 ? "opp" : "side";
    const [x, y] = seatXY(i + 1, n, rx), top = mode === "side" ? `${(50 + y).toFixed(1)}%` : "0px"; // the player opposite hangs from the top edge of the table
    el.style.left = `calc(50% + ${x.toFixed(1)}px)`; el.style.top = top;
    for (const m of ["opp", "side", "mate"]) el.classList.toggle(m, m === mode);
    el.classList.toggle("tm1", p.team && o.team === 1);
    el.classList.toggle("tm2", p.team && o.team === 2);
    const on = live && o.id === p.turn;
    el.classList.toggle("turn", on);
    if (el._on !== on) { el._on = on; el.querySelector(".tmw").innerHTML = tmHtml(on); }
    const rvs = p.reveals[o.id] || [], fsc = mode === "opp" ? osc : sc, mh = solo ? (p.mateHands?.[o.id] || []) : [], fk = [o.count, mode, Math.round(rot), fsc, rvs.map(c => c.id).join(","), solo ? mh.map(c => c.id).join(",") : ""].join("|");
    if (el._fk !== fk) {
      el._fk = fk; const fw = el.querySelector(".fanw");
      fw.style.height = mode === "opp" ? Math.round(64 * fsc + 4 + (rvs.length ? 34 * fsc : 0)) + "px" : solo ? mateH(mh.length) + "px" : "";
      fw.innerHTML = solo ? mateHtml(mh) : fanHtml(o, mode === "opp" ? "opp" : "side", rot, fsc, rvs);
      el.querySelector(".cnt").textContent = o.count;
    }
    const pl = player(o.id), avk = pl.id + "|" + pl.icon + "|" + pl.nick + "|" + isMate;
    if (el._av !== avk) { el._av = avk; el.querySelector(".avs").innerHTML = avatar(pl, 40); el.querySelector(".nm2").textContent = pl.nick + (isMate ? " (team)" : ""); }
    const ps = el.querySelector(".psn"); ps.hidden = !o.poison; if (o.poison) ps.innerHTML = "&#9760; " + o.poison;
  });
  for (const [id, el] of S.sEls) if (!keep.has(id)) { el.remove(); S.sEls.delete(id); }
}

// Tap someone's hand: small pop-up (same style as game creation) with the cards you can see of it.
function openHandSheet(pid) {
  const p = S.data?.play, o = p?.order.find(x => x.id === pid); if (!o) return;
  const mate = (p.mates || []).includes(pid), cards = mate ? (p.mateHands?.[pid] || []) : (p.reveals[pid] || []), unknown = o.count - cards.length;
  openSheet(`<div class="modal"><div class="gtop2">${avatar(player(pid), 44)}<b>${esc(nick(pid))}${mate ? " (teamgenoot)" : ""}</b></div>
    <div class="set-l">${o.count} kaart${o.count === 1 ? "" : "en"}${mate ? "" : ` \u00b7 ${cards.length} gezien`}</div>
    ${cards.length ? `<div class="hv">${cards.map(c => `<div class="hvc">${cardHtml(c)}<small>${esc(cardName(c))}</small></div>`).join("")}</div>` : `<p class="hint">Nog geen kaarten zichtbaar. Speel een X-Ray om te kijken.</p>`}
    ${unknown > 0 && cards.length ? `<p class="hint">+ ${unknown} onbekend</p>` : ""}
    <button class="btn" data-x="1">Sluiten</button></div>`, "center");
  $("#sheet").onclick = e => { if (e.target === $("#sheet") || e.target.closest("[data-x]")) closeSheet(); };
}

// The played-card pile: last few cards stacked with their corners showing; the newest one carries the colour ring.
function updPile(p) {
  const list = [...(p.pile || []), p.top].slice(-6), host = $("#pilebox"), keep = new Set(list.map(c => c.id));
  list.forEach((c, i) => {
    let el = S.pEls.get(c.id);
    if (!el) { el = document.createElement("div"); el.innerHTML = cardHtml(c); el.style.transform = `translate(${slot(c.id).dx}px,${slot(c.id).dy}px) rotate(${slot(c.id).rot}deg)`; S.pEls.set(c.id, el); }
    if (host.children[i] !== el) host.insertBefore(el, host.children[i] || null);
    el.className = "pi" + (i === list.length - 1 ? " ring-" + p.color : "");
  });
  for (const [id, el] of S.pEls) if (!keep.has(id)) { el.remove(); S.pEls.delete(id); }
  S.pileTop = S.pEls.get(p.top.id);
  if (S.opt && S.opt.id === p.top.id) { S.opt.el.remove(); S.opt = null; } // the real top card replaces the flying copy
}

// Hand: cards are kept as the same DOM elements between updates, only moved/toggled (images never reload).
function updHand(p, myTurn) {
  const h = p.hand, cut = Math.ceil(h.length / 2), rows = h.length > 10 ? [h.slice(0, cut), h.slice(cut)] : [h], W = Math.min(innerWidth, 520) - 20, host = $("#hand"), keep = new Set(), fresh = [], first = !S.handInit;
  while (host.children.length < rows.length) { const r = document.createElement("div"); r.className = "hrow"; host.appendChild(r); }
  while (host.children.length > rows.length) host.lastChild.remove();
  rows.forEach((r, ri) => {
    const rowEl = host.children[ri], step = r.length > 1 ? Math.min(56, (W - 64) / (r.length - 1)) : 0;
    r.forEach((c, i) => {
      keep.add(c.id);
      let el = S.hEls.get(c.id);
      if (!el) { const t = document.createElement("div"); t.innerHTML = cardHtml(c, "", `data-c="${c.id}"`); el = t.firstChild; S.hEls.set(c.id, el); if (p.status === "play" && (!first || h.length <= 8)) fresh.push(el); }
      if (rowEl.children[i] !== el) rowEl.insertBefore(el, rowEl.children[i] || null);
      el.style.marginLeft = (i ? step - 64 : 0) + "px";
      const can = myTurn && p.playable.includes(c.id);
      el.classList.toggle("yes", can);
      el.classList.toggle("no", myTurn && !can);
      el.classList.toggle("sel", c.id === S.sel);
    });
  });
  for (const [id, el] of S.hEls) if (!keep.has(id)) { el.remove(); S.hEls.delete(id); }
  S.handInit = true;
  if (fresh.length) dealIn(fresh);
}

function updMe(myTurn, psn) {
  const me = $("#me"), pl = player(S.me);
  me.classList.toggle("turn", myTurn);
  if (me._t !== myTurn) { me._t = myTurn; me.querySelector(".tmw").innerHTML = tmHtml(myTurn); }
  const k = pl.id + "|" + pl.icon + "|" + pl.nick;
  if (me._av !== k) { me._av = k; me.querySelector(".avw").innerHTML = avatar(pl, 48) + '<i class="psn" hidden></i>'; me.querySelector(".mn").textContent = pl.nick; }
  const ps = me.querySelector(".psn"); ps.hidden = !psn; if (psn) ps.innerHTML = "&#9760; " + psn;
}

function updOverlays(p) {
  const key = [S.pick, p.status, S.endStage].join("|");
  if (S.ovKey === key) return;
  S.ovKey = key;
  $("#govs").innerHTML = `${S.pick ? `<div class="gover" data-col=""><div class="pick4">${["red", "yellow", "green", "blue"].map(c => `<button class="c-${c}" data-col="${c}" aria-label="${c}"></button>`).join("")}<div class="pcard">${cardHtml(p.hand.find(x => x.id === S.pick) || p.top)}</div></div><div class="sheet-title">Kies een kleur</div></div>` : ""}${p.status === "done" ? endHtml(p) : ""}`;
}

function renderGame() {
  const p = S.data?.play, g = $("#game");
  if (!p || S.gameHidden) { g.hidden = true; return; }
  g.hidden = false;
  g.classList.toggle("imp", p.type === "imposter"); g.classList.toggle("bbb", p.type === "bimbam"); if (p.type === "pesten") return renderPesten(); if (p.type === "imposter") return renderImp(); if (p.type === "bimbam") return renderBbb();
  if (!$("#stage")) { resetTable(); $("#gBody").innerHTML = gshell(); S.ovKey = null; }
  const live = p.status === "play", myTurn = live && p.turn === S.me;
  const mi = Math.max(0, p.order.findIndex(o => o.id === S.me));
  const opps = [...p.order.slice(mi + 1), ...p.order.slice(0, mi)];
  if (!myTurn || !p.playable.includes(S.sel)) S.sel = null;
  if (p.status === "done" && S.endGid !== p.gid) {
    S.endGid = p.gid; S.endStage = 0; clearTimeout(S.endT); confetti();
    S.endT = setTimeout(() => { if (S.endStage === 0) { S.endStage = 1; renderGame(); } }, 3500);
  }
  $("#gTitle").textContent = ["Ocho", p.mode === "chaotic" && "Chaotisch", p.mode === "custom" && "Aangepast", p.team && (p.teamMode || "2v2"), p.blitz && "\u26a1"].filter(Boolean).join(" ");
  $("#gDir").innerHTML = p.dir > 0 ? "&#8635;" : "&#8634;";
  updSeats(p, opps, live);
  updPile(p);
  const pend = $("#pend"); pend.textContent = "+" + p.pending; pend.style.visibility = p.pending ? "visible" : "hidden";
  $("#drawPile").classList.toggle("can", myTurn);
  const st = $("#status");
  st.textContent = !live ? "" : myTurn ? (p.reflect ? `Speel een schild of pak ${p.pending} kaarten` : p.pending ? `Speel +2, +4 of een schild, of pak ${p.pending}` : "Jij bent aan de beurt") : `${nick(p.turn)} is aan de beurt`;
  st.classList.toggle("mine", myTurn);
  if (myTurn && !S.wasMine) turnBanner(true); else if (!myTurn) turnBanner(false);
  if (myTurn && !S.wasMine && !REDUCED) st.animate([{ scale: .6, opacity: 0 }, { scale: 1.15, opacity: 1, offset: .6 }, { scale: 1 }], { duration: 420, easing: "ease-out" });
  S.wasMine = myTurn;
  $("#gline").textContent = lastText(p.last) + drawText(p);
  $("#pilebox").classList.toggle("drop", !!S.sel);
  const ct = $("#ctag"), wild = p.top.c === "wild";
  ct.hidden = !wild; if (wild) { ct.textContent = "Kleur: " + kleur(p.color); ct.style.background = FXC[p.color]; ct.style.color = p.color === "yellow" ? "#222" : "#fff"; }
  updHand(p, myTurn);
  updMe(myTurn, p.order[mi]?.poison);
  updOverlays(p);
  runFx(p);
  animLast(p);
  runDraws(p);
  placeFeed();
}

$("#game").onclick = e => {
  const p = S.data?.play; if (!p || p.type === "pesten" || p.type === "imposter" || p.type === "bimbam") return;
  if (e.target.closest("#gcomp")) return;
  const myTurn = p.status === "play" && p.turn === S.me;
  if (e.target.closest("[data-next]")) { S.endStage = 1; return renderGame(); }
  if (e.target.closest("#gMin")) { S.gameHidden = true; renderGame(); return; }
  if (e.target.closest("#gClose")) { api("ocho/close", { gid: p.gid }).then(() => { S.gameHidden = false; poll(); }); return; }
  if (e.target.closest("#gChatBtn")) return toggleGChat();
  const col = e.target.closest("[data-col]");
  if (col) {
    if (!col.dataset.col) { S.pick = null; return renderGame(); }
    return playCard(S.pick, col.dataset.col);
  }
  if (e.target.closest("#drawPile")) {
    if (!myTurn) return toast("Je bent niet aan de beurt");
    if (!REDUCED) $("#drawPile").animate([{ scale: .9 }, { scale: 1 }], { duration: 220, easing: "cubic-bezier(.2,1.6,.4,1)" });
    return gameAct({ type: "draw" });
  }
  const pb = e.target.closest("#pilebox");
  if (pb && S.sel) { // a card is selected and you tap the pile: play it (same as tapping the card again)
    const c = p.hand.find(x => x.id === S.sel);
    if (!myTurn || !c || !p.playable.includes(c.id)) return;
    if (c.c === "wild") { S.pick = c.id; return renderGame(); }
    return playCard(c.id);
  }
  const seat = e.target.closest(".seat");
  if (seat) return openHandSheet(seat.dataset.pid);
  const cd = e.target.closest("#hand [data-c]");
  if (cd) {
    if (!myTurn) { shake(cd); return toast("Je bent niet aan de beurt"); }
    const c = p.hand.find(x => x.id === +cd.dataset.c);
    if (!c || !p.playable.includes(c.id)) { shake(cd); return toast("Die kaart mag nu niet"); }
    if (S.sel !== c.id) { S.sel = c.id; return renderGame(); }
    if (c.c === "wild") { S.pick = c.id; return renderGame(); }
    return playCard(c.id);
  }
  if (S.sel && !e.target.closest(".gover")) { S.sel = null; renderGame(); }
};

// New state from the server (poll or an action's reply). Replies that arrive later than a newer one are dropped.
function applyPlay(pl) { S.applied = ++S.pseq; S.polledAt = Date.now(); S.data = { ...S.data, play: pl }; render(); }

// Playing a card: it flies to the pile immediately (optimistic), the server reply just confirms it.
async function playCard(id, color) {
  if (S.busy) return;
  const p = S.data.play, c = p.hand.find(x => x.id === id), el = S.hEls.get(id);
  if (!c || !el) return;
  S.busy = true; S.pick = null; S.sel = null; S.myFlown = id;
  const from = el.getBoundingClientRect();
  el.style.visibility = "hidden";
  S.opt = { id, el: fly(cardHtml(c), from, pileTarget(id), 0, null, slot(id).rot, true, () => landFx(c, color)) };
  renderGame();
  const r = await api("ocho/act", { gid: p.gid, type: "play", cardId: id, color });
  S.busy = false;
  if (r.error) { if (S.opt) { S.opt.el.remove(); S.opt = null; } S.myFlown = null; el.style.visibility = ""; }
  if (r.play) applyPlay(r.play); else poll();
}
async function gameAct(body) {
  if (S.busy) return;
  S.busy = true; S.pick = null; S.sel = null;
  const r = await api("ocho/act", { gid: S.data.play.gid, ...body });
  S.busy = false;
  if (r.play) applyPlay(r.play); else poll();
}

/* turn timer (server time is authoritative; this only draws the bar) */
setInterval(() => {
  const p = S.data?.play;
  if (!p || p.status !== "play") return;
  const rem = p.deadline - (p.now + Date.now() - S.polledAt);
  document.querySelectorAll(".tbar").forEach(b => { const f = Math.max(0, Math.min(1, rem / (p.turnMs || 30000))); b.style.width = f * 100 + "%"; b.style.background = `hsl(${Math.round(f * 125)} 75% 48%)`; });
  if (rem <= 0 && Date.now() - S.expPoll > 1500) { S.expPoll = Date.now(); poll(); }
}, 250);

/* card animations: a card arcs between a hand and the piles (all cards are the same size) */
const mid = r => [r.left + r.width / 2, r.top + r.height / 2];
function fly(html, from, to, delay = 0, onDone, rot = 0, keep = false, land) {
  const el = document.createElement("div"); el.className = "fly"; el.innerHTML = html;
  const [fx, fy] = mid(from), [tx, ty] = mid(to), dx = tx - fx, dy = ty - fy, mr = (Math.random() - .5) * 10;
  el.style.left = fx - 32 + "px"; el.style.top = fy - 64 + "px";
  $("#game").appendChild(el);
  const end = `translate(${dx}px,${dy}px) rotate(${rot}deg) scale(1)`;
  const a = el.animate([
    { transform: "translate(0,0) rotate(0deg) scale(1)", offset: 0 },
    { transform: `translate(${dx * .5}px,${dy * .5 - 30}px) rotate(${mr}deg) scale(1.16)`, offset: .5 },
    { transform: end, offset: 1 },
  ], { duration: 400, delay, easing: "cubic-bezier(.3,.1,.2,1)", fill: "both" });
  // keep=true: the card stays exactly on the pile until the real pile card takes over (no gap while the server answers)
  a.onfinish = () => { land && land(); if (keep) { el.style.transform = end; a.cancel(); } else { el.remove(); onDone && onDone(); } };
  return el;
}
const seatRect = pid => (pid === S.me ? $("#hand") : $(`.seat[data-pid="${pid}"] .fanw`))?.getBoundingClientRect();
function animLast(p) {
  const l = p.last; if (!l || l.seq <= S.lastSeq) return;
  S.lastSeq = l.seq;
  const seat = seatRect(l.pid), pile = $("#drawPile .card")?.getBoundingClientRect();
  if (l.type === "play") {
    if (l.pid === S.me && S.myFlown === l.card.id) { S.myFlown = null; return; } // already flew when tapped
    const topEl = S.pileTop;
    if (seat && topEl) { topEl.style.visibility = "hidden"; fly(cardHtml(l.card), seat, pileTarget(l.card.id), 0, () => { topEl.style.visibility = ""; }, slot(l.card.id).rot, false, () => landFx(l.card, p.color)); }
  }
}
// Everybody sees the same thing whenever someone has to take cards (+2/+4, Dead Red, Ghost, poison, a plain draw, a timeout):
// cards fly from the pile to THAT player, a big "+N" pops up on them and their avatar pulses red. Your own cards are dealt into your hand by dealIn().
function runDraws(p) {
  const d = p.draws; if (!d || d.seq <= S.drawSeq) return;
  S.drawSeq = d.seq;
  const pile = $("#drawPile .card")?.getBoundingClientRect(); if (!pile || REDUCED) return;
  const base = p.last && p.last.type === "play" && p.last.seq < d.seq ? 450 : 0; // let the played card land first
  d.items.forEach((it, k) => {
    const mine = it.pid === S.me, av = (mine ? $("#me .avw") : $(`.seat[data-pid="${it.pid}"] .avw`)), box = av?.getBoundingClientRect(); if (!box) return;
    if (!mine) for (let i = 0; i < Math.min(it.n, 8); i++) fly(backHtml(), pile, box, base + k * 150 + i * 90);
    setTimeout(() => {
      const [x, y] = mid(box); popText(x, y - (mine ? 70 : 34), "+" + it.n, "#ff5a5a", it.n > 3 ? 34 : 28);
      av.querySelector(".av")?.animate([{ boxShadow: "0 0 0 0 rgba(224,49,49,.95)" }, { boxShadow: "0 0 0 16px rgba(224,49,49,0)" }], { duration: 700, iterations: 2 });
    }, base + 250);
  });
}
function turnBanner(show) {
  clearTimeout(S.tbT); let b = $("#turnBanner");
  if (!show) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement("div"); b.id = "turnBanner"; $("#game").appendChild(b); }
  b.textContent = "Jij bent aan de beurt";
  if (!REDUCED) b.animate([{ translate: "0 -34px", opacity: 0 }, { translate: "0 0", opacity: 1 }], { duration: 280, easing: "cubic-bezier(.2,1.4,.4,1)" });
  S.tbT = setTimeout(() => { if (!b.isConnected) return; b.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250 }).onfinish = () => b.remove(); }, 4750); // gone after 5s at the latest
}

/* ---------- effects: everything is Web Animations, so nothing can leave the table in a broken state ---------- */
const FXC = { red: "#ff4040", yellow: "#ffd21a", green: "#34c25c", blue: "#3f8cff" }, RAINBOW = Object.values(FXC);
const fxEl = (cls, css) => { const e = document.createElement("i"); e.className = cls; e.style.cssText = css; $("#game").appendChild(e); return e; };
function shake(el) { if (!REDUCED) el.animate([{ translate: "0" }, { translate: "-6px" }, { translate: "6px" }, { translate: "-4px" }, { translate: "3px" }, { translate: "0" }], { duration: 320, easing: "ease-out" }); }
function ring(x, y, col, to = 2.6, ms = 520) {
  const e = fxEl("fxp", `left:${x - 36}px;top:${y - 36}px;width:72px;height:72px;border:4px solid ${col};box-shadow:0 0 18px ${col},inset 0 0 14px ${col}`);
  e.animate([{ scale: .35, opacity: .95 }, { scale: to, opacity: 0 }], { duration: ms, easing: "cubic-bezier(.1,.7,.3,1)" }).onfinish = () => e.remove();
}
function sparks(x, y, cols, n, dist) {
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * 6.283 + Math.random() * .5, d = dist * (.6 + Math.random() * .6), s = 5 + Math.random() * 5;
    const e = fxEl("fxp", `left:${x - s / 2}px;top:${y - s / 2}px;width:${s}px;height:${s}px;background:${cols[i % cols.length]};box-shadow:0 0 8px ${cols[i % cols.length]}`);
    e.animate([{ translate: "0 0", scale: 1, opacity: 1 }, { translate: `${Math.cos(ang) * d}px ${Math.sin(ang) * d}px`, scale: .2, opacity: 0 }], { duration: 480 + Math.random() * 260, easing: "cubic-bezier(.1,.8,.3,1)" }).onfinish = () => e.remove();
  }
}
function popText(x, y, text, col, size = 28) {
  const e = fxEl("fxt", `left:${x}px;top:${y}px;color:${col};font-size:${size}px`); e.textContent = text;
  e.animate([{ translate: "-50% 0", scale: .4, opacity: 0 }, { translate: "-50% -8px", scale: 1.25, opacity: 1, offset: .25 }, { translate: "-50% -22px", scale: 1, opacity: 1, offset: .7 }, { translate: "-50% -48px", scale: 1, opacity: 0 }], { duration: 1300, easing: "ease-out" }).onfinish = () => e.remove();
}
function wash(x, y, col) {
  const e = fxEl("fxp", `left:${x - 70}px;top:${y - 70}px;width:140px;height:140px;background:radial-gradient(circle,${col} 0%,${col}55 38%,transparent 70%)`);
  e.animate([{ scale: .3, opacity: .85 }, { scale: 5.5, opacity: 0 }], { duration: 800, easing: "cubic-bezier(.2,.6,.3,1)" }).onfinish = () => e.remove();
}
// Impact when a card lands on the pile. Plain cards get a coloured ring + sparks; wilds flood the table with the chosen colour.
function landFx(c, color) {
  if (REDUCED) return;
  const box = $("#pilebox")?.getBoundingClientRect(); if (!box) return;
  const [x, y] = mid(box), col = FXC[color] || FXC[c.c] || "#fff";
  ring(x, y, col);
  if (c.c === "wild") { popText(x, y - 92, "\u2192 " + kleur(color || "wild").toUpperCase(), col, 26); wash(x, y, col); sparks(x, y, RAINBOW, 16, 100); setTimeout(() => ring(x, y, col, 3.6, 650), 90); }
  else sparks(x, y, [col, "#fff"], 9, 70);
  if (["draw2", "draw4", "deadred"].includes(c.k)) $("#stage")?.animate([{ translate: "0 0" }, { translate: "-7px 2px" }, { translate: "6px -2px" }, { translate: "-4px 1px" }, { translate: "0 0" }], { duration: 360 });
  if (c.k === "reverse") $("#gDir")?.animate([{ rotate: "0deg", scale: 1 }, { rotate: "360deg", scale: 1.7, offset: .5 }, { rotate: "720deg", scale: 1 }], { duration: 700, easing: "ease-in-out" });
}
// Cards you draw leave the draw pile face-down, flip in mid-air and settle into your hand.
function dealIn(els) {
  const pile = $("#drawPile .card")?.getBoundingClientRect();
  if (!pile || REDUCED) return;
  const [px, py] = mid(pile);
  els.forEach((el, i) => {
    const [cx, cy] = mid(el.getBoundingClientRect()), dx = px - cx, dy = py - cy;
    const back = document.createElement("div"); back.className = "flipback"; back.innerHTML = backHtml(); el.appendChild(back);
    const o = { duration: 520, delay: Math.min(i, 7) * 90, easing: "cubic-bezier(.25,.8,.3,1)", fill: "both" };
    el.style.zIndex = 20;
    back.animate([{ opacity: 1, offset: 0 }, { opacity: 1, offset: .49 }, { opacity: 0, offset: .5 }, { opacity: 0, offset: 1 }], o);
    const a = el.animate([
      { translate: `${dx}px ${dy}px`, scale: "1 1", rotate: "-12deg", offset: 0 },
      { translate: `${dx * .45}px ${dy * .45 - 46}px`, scale: "0.04 1.12", rotate: "-4deg", offset: .5 },
      { translate: "0px 0px", scale: "1 1", rotate: "0deg", offset: 1 },
    ], o);
    a.onfinish = () => { a.cancel(); back.remove(); el.style.zIndex = ""; el.animate([{ scale: 1.1 }, { scale: 1 }], { duration: 160, easing: "ease-out" }); };
  });
}
function confetti() {
  if (REDUCED) return;
  const cols = [...RAINBOW, "#fff", "#ffd91a"];
  for (let i = 0; i < 48; i++) {
    const w = 6 + Math.random() * 6;
    const e = fxEl("cf", `left:${Math.random() * innerWidth}px;top:-16px;width:${w}px;height:${w * 1.6}px;background:${cols[i % cols.length]}`);
    e.animate([{ translate: "0 0", rotate: "0deg" }, { translate: `${(Math.random() - .5) * 180}px ${innerHeight + 40}px`, rotate: `${(Math.random() - .5) * 1000}deg` }], { duration: 1800 + Math.random() * 1500, delay: Math.random() * 500, easing: "cubic-bezier(.3,.2,.5,1)", fill: "backwards" }).onfinish = () => e.remove();
  }
}

/* special cards: no pop-ups. Only the Blue Ghost tie-break wheel is shown, because it decides who loses.
   The loser's 2 cards are only dealt by the server AFTER the wheel (see WHEEL_MS in ocho-engine.mjs), so nothing spoils the result. */
function runFx(p) {
  const f = p.fx; if (!f || f.seq <= S.fxSeq) return;
  S.fxSeq = f.seq;
  if (f.type === "wheel") spinWheel(f);
}
function spinWheel(f) {
  const w = $("#wheel"), ids = f.cands, n = ids.length, li = ids.indexOf(f.loser);
  const total = 14 + Math.floor(Math.random() * n), start = (((li - total) % n) + n) % n;
  w.hidden = false;
  let k = 0;
  const show = (i, final) => { w.innerHTML = `<div class="modal center-t"><div class="sheet-title">Blue Ghost kiest...</div>${avatar(player(ids[i]), 96, final ? "ring" : "")}<div class="nm">${esc(nick(ids[i]))}</div></div>`; };
  const step = () => {
    show((start + k) % n, k === total);
    if (k++ < total) return setTimeout(step, 60 + k * 9);
    setTimeout(() => { w.hidden = true; }, 1000);
  };
  step();
}

/* in-game chat: the input is a permanent bar at the bottom (the top-bar chat button just focuses it). Messages (and stickers) always stack on the left,
   just above your hand; each new one slides in at the bottom and older ones glide up. They never take taps.
   In-game messages are sent with the game id: the server keeps them in that game only (S.data.gchat), they never appear in the lobby chat. */
function placeFeed() {
  const f = $("#gchat"); if (!f) return;
  const m = $(".mine-area")?.getBoundingClientRect(), c = $("#gcomp"), top = c && !c.hidden ? c.getBoundingClientRect().top : Infinity;
  f.style.setProperty("--fb", Math.max(8, innerHeight - Math.min(m ? m.top : innerHeight - 170, top) + 6) + "px");
}
function toggleGChat(force) {
  if (force === false) $("#gcMenu").hidden = true; else $("#gcIn").focus();
  placeFeed();
}
async function sendG() {
  const i = $("#gcIn"), text = i.value.trim(); if (!text) return;
  i.value = "";
  await api("chat", { text, gid: S.data?.play?.gid }); poll();
}
$("#gcIn").onkeydown = e => { if (e.key === "Enter") sendG(); };
$("#gcSend").onclick = sendG;
$("#gcStk").onclick = () => { const m = $("#gcMenu"); m.hidden = !m.hidden; placeFeed(); };
$("#gcMenu").onclick = stickerClick(() => toggleGChat(false), true);
if (window.visualViewport) { // keep the bottom input above the on-screen keyboard
  const kb = () => { const v = visualViewport; document.documentElement.style.setProperty("--kb", Math.max(0, innerHeight - v.height - v.offsetTop) + "px"); placeFeed(); };
  visualViewport.addEventListener("resize", kb); visualViewport.addEventListener("scroll", kb);
}
function spawnBubble(c) {
  const host = $("#gchat"), p = player(c.from); if (!host) return;
  placeFeed();
  while (host.children.length >= 5) host.firstChild.remove();
  const kids = [...host.children], before = kids.map(k => k.getBoundingClientRect().top);
  const m = document.createElement("div"); m.className = "gm" + (c.from === S.me ? " mine" : "");
  const body = c.type === "sticker" ? `<img class="gms" src="${S.stickerBase}${encodeURIComponent(c.sticker)}" alt="" onerror="stkErr(this)">` : `<div class="gbi">${esc(String(c.text).slice(0, 120))}</div>`;
  m.innerHTML = `<span class="gmav">${avatar(p, 28)}</span><div class="gmb"><small>${c.from === S.me ? "Jij" : esc(p?.nick)}</small>${body}</div>`;
  host.appendChild(m);
  if (!REDUCED) {
    kids.forEach((k, i) => { const d = before[i] - k.getBoundingClientRect().top; if (d) k.animate([{ translate: `0 ${d}px` }, { translate: "0 0" }], { duration: 280, easing: "cubic-bezier(.2,.9,.3,1)" }); });
    m.animate([{ translate: "0 22px", scale: ".85", opacity: 0 }, { translate: "0 0", scale: "1", opacity: 1 }], { duration: 280, easing: "cubic-bezier(.2,1.3,.4,1)" });
  }
  setTimeout(() => { if (!m.isConnected) return; m.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300 }).onfinish = () => m.remove(); }, 6000);
}
function chatFx() {
  const ch = S.data?.gchat || [], p = S.data?.play, latest = ch.length ? ch[ch.length - 1].id : null;
  if (!S.cInit || !p || S.gameHidden || $("#game").hidden) { S.cInit = true; S.cSeen = latest; return; }
  const idx = S.cSeen ? ch.findIndex(c => c.id === S.cSeen) : -1;
  const fresh = idx >= 0 ? ch.slice(idx + 1) : S.cSeen ? ch.slice(-3) : ch;
  S.cSeen = latest;
  for (const c of fresh) if (c.type !== "result" && !c.system && p.order.some(o => o.id === c.from)) spawnBubble(c);
}

/* Assets/Games/Ocho/Background.png is the pattern behind every card's art (resolved once so cards don't spam 404s) */
async function resolveBg() {
  const loads = u => new Promise(res => { const im = new Image(); im.onload = () => res(true); im.onerror = () => res(false); im.src = u; });
  const dirs = ["/games/Ocho/", "/games/ocho/", "/Assets/Games/Ocho/", "/Assets/Games/ocho/", "/Assets/games/Ocho/", "/Assets/games/ocho/"];
  // 1) folder listing (Live Server / dev servers): any file with "background" in its name
  for (const d of dirs) {
    try {
      const r = await fetch(d); if (!r.ok) continue;
      const m = [...(await r.text()).matchAll(/href="([^"]+)"/g)].map(x => decodeURIComponent(x[1])).find(h => /background[^/]*\.(png|jpe?g|webp|gif)$/i.test(h));
      if (m) { const u = m.startsWith("/") ? m : d + m; if (await loads(u)) return setBg(u); }
    } catch {}
  }
  // 2) guess common names
  for (const d of dirs) for (const f of ["Background.png", "background.png", "Background.jpg", "background.jpg", "Background.webp"]) if (await loads(d + f)) return setBg(d + f);
  console.info("[club] Background.png not found in Assets/Games/Ocho");
}
function setBg(u) { console.info("[club] card background:", u); S.bgSrc = u; if ($("#gBody")) resetTable(); S.last.play = null; if (S.data) render(); }
resolveBg();