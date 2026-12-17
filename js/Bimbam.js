/* ================= BIM BAM BAAP =================
   Table screen. renderGame() (ocho.js) hands over to renderBbb() when the play state has type "bimbam".
   Load order in index.html: core, lobby, create, ocho, imposter, bimbam, boot. Uses (at call time): $, S, api, esc, avatar, nick, player, poll, applyPlay, renderGame, resetTable, openSheet, closeSheet. */

// Cannabis leaf (7 leaflets), used as the game cover and as a table decoration.
const BBB_LEAF = (() => {
  const L = [[0, 44, 7], [-35, 38, 6], [35, 38, 6], [-70, 30, 5], [70, 30, 5], [-105, 20, 4], [105, 20, 4]];
  return `<svg viewBox="-50 -50 100 100" class="leaf" aria-hidden="true"><g fill="currentColor" transform="translate(0 8)">${L.map(([a, l, w]) => `<path transform="rotate(${a})" d="M0 0C${-w} ${-l * .3} ${-w * .7} ${-l * .8} 0 ${-l}C${w * .7} ${-l * .8} ${w} ${-l * .3} 0 0Z"/>`).join("")}<rect x="-1.6" y="0" width="3.2" height="22" rx="1"/></g></svg>`;
})();
const BB_RAR = { common: "Gewoon", rare: "Zeldzaam", legendary: "Legendarisch" }, BB_CAT = { theme: "Thema", drinking: "Drinken", smoking: "Roken", sober: "Nuchter" };
const BB_END = { host: "De spelleider heeft het spel beëindigd.", rounds: "Alle rondes zijn gespeeld." };

const bbShell = () => `<div class="gtop"><button class="round" id="bMin" aria-label="Minimaliseren">&#8249;</button><b>Bim Bam Baap</b><button class="round" id="bGear" aria-label="Thema’s beheren">⚙</button><span class="bpill" id="bRound"></span></div>
<div id="bbb"><div class="bsmoke"><i></i><i></i><i></i><i></i></div><div id="bMain"></div><div id="bLive"></div><div id="bFoot"></div></div>`;

function bbMain(p) {
  const me = S.me, st = p.status;
  if (st === "turn") {
    const mine = p.turn === me;
    return `<div class="bwho">${avatar(player(p.turn), 54)}<span>${mine ? "Jij bent aan de beurt!" : esc(nick(p.turn)) + " is aan de beurt"}</span></div>
      <div class="bring"><svg viewBox="0 0 200 200"><circle class="bg" cx="100" cy="100" r="88"/><circle class="fg" id="bArc" cx="100" cy="100" r="88" transform="rotate(-90 100 100)"/></svg>
        <div class="bin">${p.letter ? `<small>BEGINLETTER</small><b>${esc(p.letter)}</b>` : "<small>TIJD</small>"}<em id="bSec"></em></div></div>
      <div class="btheme"><small>THEMA</small><b>${esc(p.theme)}</b></div>
      ${mine ? `<button class="btn big" id="bSaid">Volgend thema</button>`
        : `<p class="bsub">Wachten op ${esc(nick(p.turn))}...</p>`}`;
  }
  if (st === "bonus") {
    const b = p.bonus, can = b.pid === me || (p.isHost && b.cat !== "theme");
    return `<div class="bbonus ${b.rarity}"><small>BIM BAM BAAP BONUS</small><div class="btags"><i class="brar">${BB_RAR[b.rarity] || b.rarity}</i><i class="bcat">${BB_CAT[b.cat] || b.cat}</i></div>
      <p class="btext">${esc(b.text)}</p><div class="bwho">${b.who === "all" ? `<span>Iedereen!</span>` : `${avatar(player(b.pid), 44)}<span>${b.pid === me ? "Jij" : esc(nick(b.pid))}</span>`}</div></div>
      ${can ? `${b.cat === "theme" ? '<input id="bCustom" class="bword" maxlength="60" placeholder="Thema voor de volgende speler">' : ""}<button class="btn big" id="bDone">Verder</button>` : `<p class="bsub">Wachten op ${esc(nick(b.pid))}...</p>`}`;
  }
  if (st === "done") {
    const rows = p.stats.slice().sort((a, b) => b.said - a.said).map(s => `<div class="brow">${avatar(player(s.id), 36)}<b>${esc(nick(s.id))}</b><span>${s.said} woord${s.said === 1 ? "" : "en"}${s.fails ? ` \u00b7 ${s.fails} keer te laat` : ""}</span></div>`).join("");
    return `<div class="bleaf">${BBB_LEAF}</div><div class="btitle">Spel afgelopen</div><p class="bsub">${BB_END[p.ended] || ""} ${p.said} woord${p.said === 1 ? "" : "en"}, ${p.bonuses} bonus${p.bonuses === 1 ? "" : "sen"}.</p>
      <div class="bstats">${rows}</div><button class="btn big" id="bClose">Sluiten</button>`;
  }
  return "";
}

function bbLive(p) {
  const txt = p.last?.timeout ? nick(p.last.pid) + " was te laat." : "";
  if (p.status === "done") return "";
  return `${txt ? `<p class="blast">${esc(txt)}</p>` : ""}<div class="bchips">${p.order.map(id => `<div class="bchip ${p.status === "turn" && id === p.turn ? "cur" : ""}">${avatar(player(id), 38)}<span>${esc(nick(id))}</span></div>`).join("")}</div>`;
}

function renderBbb() {
  const p = S.data.play;
  if (!$("#bbb")) { resetTable(); $("#gBody").innerHTML = bbShell(); S.bbKey = null; }
  // the middle part is rebuilt only when the phase changes, so a half-typed word is never wiped by a poll
  const key = [p.gid, p.status, p.n, p.turn, p.letter, p.theme, p.bonus?.text || "", p.isHost].join("|");
  if (S.bbKey !== key) { S.bbKey = key; $("#bMain").innerHTML = bbMain(p); }
  $("#bLive").innerHTML = bbLive(p);
  $("#bFoot").innerHTML = p.isHost && p.status !== "done" ? `<button class="bend" id="bEnd">Spel stoppen</button>` : ""; // the host can always end it
  $("#bRound").textContent = p.status === "done" ? "" : `Ronde ${p.round}${p.rounds ? "/" + p.rounds : ""}`;
}

function bbAct(body) {
  const p = S.data?.play; if (!p || S.busy) return;
  S.busy = true;
  return api("bbb/act", { gid: p.gid, ...body }).then(r => { S.busy = false; if (r.play) applyPlay(r.play); else poll(); });
}
$("#gBody").addEventListener("click", e => {
  const p = S.data?.play; if (!p || p.type !== "bimbam") return;
  const t = s => e.target.closest(s);
  if (t("#bMin")) { S.gameHidden = true; return renderGame(); }
  if (t("#bGear")) return bbThemes(closeSheet);
  if (t("#bSaid")) return bbAct({ type: "said" });
  if (t("#bDone")) return bbAct({ type: "bonusDone", theme: $("#bCustom")?.value });
  if (t("#bEnd")) { if (confirm("Spel voor iedereen stoppen?")) bbAct({ type: "end" }); return; }
  if (t("#bClose")) api("bbb/close", { gid: p.gid }).then(() => { S.gameHidden = false; poll(); });
});
$("#gBody").addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "bCustom") $("#bDone")?.click(); });

/* timer ring (server time is authoritative; this only draws it) */
setInterval(() => {
  const p = S.data?.play;
  if (!p || p.type !== "bimbam" || p.status !== "turn" || S.gameHidden) return;
  const rem = p.deadline - (p.now + Date.now() - S.polledAt), f = Math.max(0, Math.min(1, rem / p.span));
  const a = $("#bArc"), s = $("#bSec");
  if (a) { a.style.strokeDashoffset = (1 - f) * 553; a.style.stroke = `hsl(${Math.round(f * 125)} 80% 52%)`; }
  if (s) s.textContent = Math.max(0, Math.ceil(rem / 1000)) + "s";
  if (rem <= 0 && Date.now() - S.expPoll > 1500) { S.expPoll = Date.now(); poll(); }
}, 250);

/* Host only, before pressing Play: decide the turn order. Called from the Games tab ("Volgorde kiezen"). */
function openBbbOrder(gid) {
  const g = S.data.games.find(x => x.gid === gid); if (!g) return;
  let o = [...g.players];
  openSheet("<div></div>", "center");
  const draw = () => {
    $("#sheet").innerHTML = `<div class="modal"><div class="sheet-title">Speelvolgorde</div><p class="hint">De bovenste speler begint. Nieuwe spelers komen onderaan.</p>
      ${o.map((id, i) => `<div class="bord"><b>${i + 1}</b>${avatar(player(id), 36)}<span>${esc(nick(id))}</span><button data-up="${i}" ${i ? "" : "disabled"} aria-label="Omhoog">&#9650;</button><button data-dn="${i}" ${i < o.length - 1 ? "" : "disabled"} aria-label="Omlaag">&#9660;</button></div>`).join("")}
      <div class="deckfoot"><div class="two"><button class="btn ghost" data-shuf="1">Schudden</button><button class="btn" data-ok="1">Opslaan</button></div></div></div>`;
  };
  draw();
  $("#sheet").onclick = async e => {
    if (e.target === $("#sheet")) return closeSheet();
    const u = e.target.closest("[data-up]"), d = e.target.closest("[data-dn]");
    const swap = (i, j) => { [o[i], o[j]] = [o[j], o[i]]; draw(); };
    if (u) return swap(+u.dataset.up, +u.dataset.up - 1);
    if (d) return swap(+d.dataset.dn, +d.dataset.dn + 1);
    if (e.target.closest("[data-shuf]")) { o.sort(() => Math.random() - .5); return draw(); }
    if (e.target.closest("[data-ok]")) { await api("game/order", { gid, order: o }); closeSheet(); poll(); }
  };
}
function bbThemes(back) {
  openSheet(`<div class="modal"><div class="gtop2"><button class="round" id="bbBack" aria-label="Terug">‹</button><b>Thema’s beheren</b></div>
    <p class="hint">Nieuwe thema’s doen mee vanaf het volgende spel. Iedereen kan dit logboek bekijken.</p>
    <form id="bbAdd"><input class="bword" required maxlength="60" placeholder="Nieuw thema" aria-label="Nieuw thema"><button class="btn">Toevoegen</button></form>
    <div id="themeLog">Laden…</div></div>`, "center");
  const list = $("#themeLog"), form = $("#bbAdd");
  $("#bbBack").onclick = back;
  let seq = 0;
  async function update(theme) {
    const n = ++seq;
    const r = await api("bbb/themes", { theme });
    if (seq !== n) return;
    if (!r.log) { list.textContent = "Logboek niet beschikbaar."; return; }
    list.innerHTML = r.log.map(t => `<p>${esc(t.theme)}<small>${esc(nick(t.by))} · ${new Date(t.ts).toLocaleString("nl-NL")}</small></p>`).join("") || "Nog geen thema’s toegevoegd.";
    if (theme) form.reset();
  }
  form.onsubmit = e => { e.preventDefault(); const t = form.querySelector("input").value.trim(); if (t) update(t); };
  update();
}
