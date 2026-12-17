/* ================= GAME CREATION =================
   Everything for "choose a game -> settings -> custom deck -> create".
   Moved out of lobby.js. Load order in index.html: core, lobby, create, ocho, boot.
   Uses (from other files, at call time only): $, S, api, esc, avatar, toast, poll, setTab, openSheet, closeSheet, cardErr (lobby/core), cardHtml (ocho). */

const cover = id => id === "pesten" ? `<span class="cover pcover">♠</span>` : id === "bimbam" ? `<span class="cover bbbcover">${BBB_LEAF}</span>` : `<span class="cover"><img src="/games/${id === "ocho" ? "Ocho" : id === "imposter" ? "Imposter" : esc(id)}/Cover.png" alt="" onerror="cardErr(this)"></span>`;

function openNewGame(target) {
  const types = S.data.gameTypes.filter(t => !(target && (t.id === "imposter" || t.id === "bimbam"))); // imposter needs 3+ players, so no 1v1
  openSheet(`<div class="modal"><div class="sheet-title">${target ? "Uitdagen voor 1 tegen 1" : "Kies een spel"}</div>${types.map(t => `<button class="gt" data-t="${t.id}">${cover(t.id)}<span><b>${esc(t.name)}</b><small>${esc(t.desc || "")}</small></span></button>`).join("")}</div>`, "center");
  $("#sheet").onclick = e => {
    if (e.target === $("#sheet")) return closeSheet();
    const b = e.target.closest("[data-t]"); if (b) gameSettings(b.dataset.t, target);
  };
}

/* Ocho settings are remembered (per player, until you clear the app's data): the next "create game" opens with what you picked last time. */
const BASE = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "skip", "reverse", "draw2"]; // one base pack = these, in all 4 colours
const DECK_ROWS = [
  ["Basispakket", [["pack", "Basispakket<br><small>1–9, overslaan, omkeren en +2 in elke kleur</small>"]]],
  ["Jokers · 1× per kaart", [["draw4", "+4"], ["shield", "Shield"], ["xray", "X-Ray"]]],
  ["Chaos · 1× per kaart", [["deadred", "Dead Red"], ["ghost", "Blue Ghost"], ["thief", "Yellow Thief"], ["poison", "Green Poison"]]],
];
const WILDK = ["draw4", "shield", "xray"], dmax = () => 10;
const DECK_COL = { draw4: "wild", shield: "wild", xray: "wild", deadred: "red", ghost: "blue", thief: "yellow", poison: "green" };
const deckDefault = () => Object.fromEntries(DECK_ROWS.flatMap(g => g[1]).map(([k]) => [k, k === "xray" ? 4 : /^(deadred|ghost|thief|poison)$/.test(k) ? 0 : 2]));
const deckTotal = c => Object.entries(c).reduce((t, [k, n]) => t + n * (k === "pack" ? BASE.length * 4 : WILDK.includes(k) ? 1 : 4), 0);
const deckProblem = (c, players) => !c.pack ? "Voeg minstens één basispakket toe." : deckTotal(c) < players * 8 + 12 ? `Te weinig kaarten. Minimaal ${players * 8 + 12} voor ${players} spelers.` : "";
const deckOut = c => { const o = {}; for (const [k, n] of Object.entries(c)) { if (k === "pack") BASE.forEach(b => (o[b] = n)); else o[k] = n; } return o; }; // pack 3x -> every base card 3x
const loadDeck = pr => { const d = deckDefault(), s = pr.custom || {}; return Object.fromEntries(Object.keys(d).map(k => [k, s[k] ?? d[k]])); }; // ignores old saved per-card keys
const PREF0 = { size: 4, mode: "normal", team: false, blitz: false, custom: null };
const loadPrefs = () => { try { return { ...PREF0, ...JSON.parse(localStorage.getItem("ochoprefs:" + S.me) || "{}") }; } catch { return { ...PREF0 }; } };
const savePrefs = p => { try { localStorage.setItem("ochoprefs:" + S.me, JSON.stringify(p)); } catch {} };
// Team modes (player counts must match TEAM_MODES in ocho-engine.mjs). team is false (free for all) or one of these keys.
const TEAMS = { "2v2": 4, "3v3": 6, "2v2v2": 6 };
const TEAM_HINT = { "2v2": "4 spelers, 2 teams van 2.", "3v3": "6 spelers, 2 teams van 3.", "2v2v2": "6 spelers, 3 teams van 2." };

function gameSettings(type, target) {
  if (type === "pesten") return pestSettings(target);
  if (type === "imposter") return imposterSettings(S.data.gameTypes.find(x => x.id === type));
  if (type === "bimbam") return bimbamSettings(S.data.gameTypes.find(x => x.id === type));
  const t = S.data.gameTypes.find(x => x.id === type), pr = loadPrefs();
  let size = target ? 2 : pr.size, mode = pr.mode, team = target ? false : (pr.team === true ? "2v2" : TEAMS[pr.team] ? pr.team : false), blitz = pr.blitz, custom = loadDeck(pr);
  const save = () => savePrefs({ size: target ? pr.size : size, mode, team: target ? pr.team : team, blitz, custom });
  const players = () => (team ? TEAMS[team] : size);
  const hints = { normal: "Kleuren, getallen en jokers.", chaotic: "Met Dead Red, Blue Ghost, Yellow Thief en Green Poison.", custom: "Kies zelf hoeveel kaarten van elk type er zijn." };
  const draw = () => {
    $("#sheet").innerHTML = `<div class="modal"><div class="gtop2"><button class="round" data-back="1" aria-label="Terug">&#8249;</button>${cover(type)}<b>${esc(t.name)}</b></div>
      ${target ? "" : `<div class="set-l">Teams</div><div class="seg two"><button data-t="0" class="${!team ? "on" : ""}">Ieder voor zich</button><button data-t="1" class="${team ? "on" : ""}">${team || "2v2"}</button></div>`}
      ${target || !team ? "" : `<div class="seg">${Object.keys(TEAMS).map(k => `<button data-tm="${k}" class="${k === team ? "on" : ""}">${k}</button>`).join("")}</div>`}
      ${target || team ? "" : `<div class="set-l">Aantal spelers</div><div class="seg">${[2, 3, 4, 5, 6, 7, 8].map(n => `<button data-n="${n}" class="${n === size ? "on" : ""}">${n}</button>`).join("")}</div>`}
      ${team ? `<p class="hint">${TEAM_HINT[team]} De teams worden geloot. Teamgenoten zitten uit elkaar, zien elkaars kaarten en winnen samen.</p>` : ""}
      <div class="set-l">Spelmodus</div><div class="seg"><button data-m="normal" class="${mode === "normal" ? "on" : ""}">Normaal</button><button data-m="chaotic" class="${mode === "chaotic" ? "on" : ""}">Chaotisch</button><button data-m="custom" class="${mode === "custom" ? "on" : ""}">Aangepast</button></div>
      <p class="hint">${hints[mode]}</p>
      ${mode === "custom" ? `<button class="btn ghost" data-deck="1">Kaartspel aanpassen \u00b7 ${deckTotal(custom)} kaarten</button>` : ""}
      <div class="set-l">Tijd per beurt</div><div class="seg two"><button data-b="0" class="${!blitz ? "on" : ""}">Normaal (30 s)</button><button data-b="1" class="${blitz ? "on" : ""}">\u26a1 Blitz (7s)</button></div>
      <button class="btn" data-go="1">Spel maken</button></div>`;
  };
  draw();
  $("#sheet").onclick = async e => {
    if (e.target === $("#sheet")) return closeSheet();
    const n = e.target.closest("[data-n]"), m = e.target.closest("[data-m]"), tm = e.target.closest("[data-t]"), sm = e.target.closest("[data-tm]"), b = e.target.closest("[data-b]");
    if (e.target.closest("[data-back]")) return openNewGame(target);
    if (n) { size = +n.dataset.n; save(); return draw(); }
    if (sm) { team = sm.dataset.tm; save(); return draw(); }
    if (tm) { team = tm.dataset.t === "1" ? (team || "2v2") : false; save(); return draw(); }
    if (m) { mode = m.dataset.m; save(); return draw(); }
    if (b) { blitz = b.dataset.b === "1"; save(); return draw(); }
    if (e.target.closest("[data-deck]")) return deckEditor(type, target, custom, players());
    if (e.target.closest("[data-go]")) {
      if (mode === "custom") { const pbm = deckProblem(custom, players()); if (pbm) { toast(pbm); return deckEditor(type, target, custom, players()); } }
      save(); closeSheet();
      const r = await api("game/create", { type, mode, size: players(), team, blitz, custom: mode === "custom" ? deckOut(custom) : undefined, target });
      if (!r.error) { await poll(); setTab("games"); }
    }
  };
}

// Custom deck sub-menu: steppers per card; "Bevestigen" stores the set (it is remembered for next time, and you can change it again whenever you like).
function deckEditor(type, target, start, players) {
  let c = { ...start };
  const back = save => { if (save) { const p = loadPrefs(); savePrefs({ ...p, custom: c }); } gameSettings(type, target); };
  const draw = () => {
    const pbm = deckProblem(c, players);
    $("#sheet").innerHTML = `<div class="modal deck"><div class="gtop2"><button class="round" data-back="1" aria-label="Terug">&#8249;</button><b>Eigen kaartspel</b><span class="dtotal">${deckTotal(c)} kaarten</span></div>
      ${DECK_ROWS.map(([title, rows]) => `<div class="set-l">${title}</div>${rows.map(([k, label]) => `<div class="drow">${cardHtml(k === "pack" ? { id: 0, c: "red", k: "9" } : { id: 0, c: DECK_COL[k] || "blue", k }, "sm")}<span>${label}</span><button data-k="${k}" data-d="-1" aria-label="Minder">&minus;</button><b>${c[k]}x</b><button data-k="${k}" data-d="1" aria-label="Meer">+</button></div>`).join("")}`).join("")}
      <div class="deckfoot">${pbm ? `<p class="hint warn">${pbm}</p>` : ""}<div class="two"><button class="btn ghost" data-reset="1">Herstellen</button><button class="btn" data-ok="1" ${pbm ? "disabled" : ""}>Bevestigen</button></div></div></div>`;
  };
  draw();
  $("#sheet").onclick = e => {
    if (e.target === $("#sheet")) return closeSheet();
    if (e.target.closest("[data-back]")) return back(false);
    if (e.target.closest("[data-reset]")) { c = deckDefault(); return draw(); }
    if (e.target.closest("[data-ok]")) return deckProblem(c, players) ? null : back(true);
    const s = e.target.closest("[data-k]");
    if (s) { const k = s.dataset.k, sc = $(".modal.deck").scrollTop; c[k] = Math.max(0, Math.min(dmax(k), c[k] + +s.dataset.d)); draw(); $(".modal.deck").scrollTop = sc; }
  };
}

/* Guess the Imposter: number of imposters (1-3) and anonymous voting. There is no player limit: the host presses Play in the Games tab. Remembered per player. */
function imposterSettings(t) {
  let pr = {}; try { pr = JSON.parse(localStorage.getItem("impprefs:" + S.me) || "{}"); } catch {}
  let imps = Math.min(3, Math.max(1, pr.imps | 0 || 1)), anon = pr.anon !== false;
  const save = () => { try { localStorage.setItem("impprefs:" + S.me, JSON.stringify({ imps, anon })); } catch {} };
  const draw = () => {
    $("#sheet").innerHTML = `<div class="modal"><div class="gtop2"><button class="round" data-back="1" aria-label="Terug">&#8249;</button>${cover("imposter")}<b>${esc(t.name)}</b></div>
      <div class="set-l">Imposters</div><div class="seg">${[1, 2, 3].map(n => `<button data-i="${n}" class="${n === imps ? "on" : ""}">${n}</button>`).join("")}</div>
      <p class="hint">${imps === 1 ? "Minimaal 3 spelers." : `Minimaal ${imps * 2 + 1} spelers zodat de imposters in de minderheid zijn.`} De spelleider start zodra iedereen meedoet.</p>
      <div class="set-l">Stemmen</div><div class="seg two"><button data-a="1" class="${anon ? "on" : ""}">Anoniem</button><button data-a="0" class="${!anon ? "on" : ""}">Openbaar</button></div>
      <p class="hint">${anon ? "Je ziet alleen het aantal stemmen per speler." : "Iedereen ziet wie op wie stemde."}</p>
      <button class="btn" data-go="1">Spel maken</button></div>`;
  };
  draw();
  $("#sheet").onclick = async e => {
    if (e.target === $("#sheet")) return closeSheet();
    if (e.target.closest("[data-back]")) return openNewGame();
    const i = e.target.closest("[data-i]"), a = e.target.closest("[data-a]");
    if (i) { imps = +i.dataset.i; save(); return draw(); }
    if (a) { anon = a.dataset.a === "1"; save(); return draw(); }
    if (e.target.closest("[data-go]")) {
      save(); closeSheet();
      const r = await api("game/create", { type: "imposter", imposters: imps, anon });
      if (!r.error) { await poll(); setTab("games"); }
    }
  };
}
/* Bim Bam Baap: seconds per turn (30/60/90), which bonus categories are on (any mix, at least one), and how many rounds (5/10/endless). Remembered per player. */
function bimbamSettings(t) {
  const CATS = [["drinking", "Drinken"], ["smoking", "Roken"], ["sober", "Nuchter"]], ALL = CATS.map(c => c[0]);
  let pr = {}; try { pr = JSON.parse(localStorage.getItem("bbbprefs:" + S.me) || "{}"); } catch {}
  let secs = [30, 60, 90].includes(pr.secs) ? pr.secs : 60, turns = [5, 10, 0].includes(pr.turns) ? pr.turns : 10;
  let cats = Array.isArray(pr.cats) ? pr.cats.filter(c => ALL.includes(c)) : ALL; if (!cats.length) cats = [...ALL];
  const save = () => { try { localStorage.setItem("bbbprefs:" + S.me, JSON.stringify({ secs, cats, turns })); } catch {} };
  const draw = () => {
    $("#sheet").innerHTML = `<div class="modal"><div class="gtop2"><button class="round" data-back="1" aria-label="Terug">&#8249;</button>${cover("bimbam")}<b>${esc(t.name)}</b><button class="round" id="bGear" aria-label="Thema’s beheren">⚙</button></div>
      <div class="set-l">Tijd per beurt</div><div class="seg">${[30, 60, 90].map(n => `<button data-s="${n}" class="${n === secs ? "on" : ""}">${n}s</button>`).join("")}</div>
      <div class="set-l">Bonussen</div><div class="seg">${CATS.map(([k, l]) => `<button data-c="${k}" class="${cats.includes(k) ? "on" : ""}">${l}</button>`).join("")}</div>
      <p class="hint">Kies één of meer categorieën. De themabonus is altijd beschikbaar.</p>
      <div class="set-l">Duur</div><div class="seg">${[[5, "5 rondes"], [10, "10 rondes"], [0, "Onbeperkt"]].map(([n, l]) => `<button data-r="${n}" class="${n === turns ? "on" : ""}">${l}</button>`).join("")}</div>
      <p class="hint">Iedere speler krijgt één beurt per ronde. Kies vooraf de volgorde. Je kunt altijd stoppen. De spelleider start zodra iedereen meedoet.</p>
      <button class="btn" data-go="1">Spel maken</button></div>`;
  };
  draw();
  $("#sheet").onclick = async e => {
    if (e.target === $("#sheet")) return closeSheet();
    if (e.target.closest("[data-back]")) return openNewGame();
    if (e.target.closest("#bGear")) return bbThemes(() => bimbamSettings(t));
    const s = e.target.closest("[data-s]"), c = e.target.closest("[data-c]"), r = e.target.closest("[data-r]");
    if (s) { secs = +s.dataset.s; save(); return draw(); }
    if (c) { const k = c.dataset.c; cats = cats.includes(k) ? cats.filter(x => x !== k) : [...cats, k]; if (!cats.length) { cats = [k]; toast("Kies er minstens één"); } save(); return draw(); }
    if (r) { turns = +r.dataset.r; save(); return draw(); }
    if (e.target.closest("[data-go]")) {
      save(); closeSheet();
      const res = await api("game/create", { type: "bimbam", secs, cats, turns });
      if (!res.error) { await poll(); setTab("games"); }
    }
  };
}