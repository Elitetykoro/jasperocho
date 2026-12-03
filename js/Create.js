/* ================= GAME CREATION =================
   Everything for "choose a game -> settings -> custom deck -> create".
   Moved out of lobby.js. Load order in index.html: core, lobby, create, ocho, boot.
   Uses (from other files, at call time only): $, S, api, esc, avatar, toast, poll, setTab, openSheet, closeSheet, cardErr (lobby/core), cardHtml (ocho). */

const cover = id => `<span class="cover"><img src="/games/${id === "ocho" ? "Ocho" : id === "imposter" ? "Imposter" : esc(id)}/Cover.png" alt="" onerror="cardErr(this)"></span>`;

function openNewGame(target) {
  const types = S.data.gameTypes.filter(t => !(target && t.id === "imposter")); // imposter needs 3+ players, so no 1v1
  openSheet(`<div class="modal"><div class="sheet-title">${target ? "Challenge to 1v1" : "Choose a game"}</div>${types.map(t => `<button class="gt" data-t="${t.id}">${cover(t.id)}<span><b>${esc(t.name)}</b><small>${esc(t.desc || "")}</small></span></button>`).join("")}</div>`, "center");
  $("#sheet").onclick = e => {
    if (e.target === $("#sheet")) return closeSheet();
    const b = e.target.closest("[data-t]"); if (b) gameSettings(b.dataset.t, target);
  };
}

/* Ocho settings are remembered (per player, until you clear the app's data): the next "create game" opens with what you picked last time. */
const BASE = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "skip", "reverse", "draw2"]; // one base pack = these, in all 4 colours
const DECK_ROWS = [
  ["Base pack", [["pack", "Base pack<br><small>1-9, Skip, Reverse, +2 in every colour</small>"]]],
  ["Wild: 1x = one card", [["draw4", "+4"], ["shield", "Shield"], ["xray", "X-Ray"]]],
  ["Chaos: 1x = one card", [["deadred", "Dead Red"], ["ghost", "Blue Ghost"], ["thief", "Yellow Thief"], ["poison", "Green Poison"]]],
];
const WILDK = ["draw4", "shield", "xray"], dmax = () => 10;
const DECK_COL = { draw4: "wild", shield: "wild", xray: "wild", deadred: "red", ghost: "blue", thief: "yellow", poison: "green" };
const deckDefault = () => Object.fromEntries(DECK_ROWS.flatMap(g => g[1]).map(([k]) => [k, k === "xray" ? 4 : /^(deadred|ghost|thief|poison)$/.test(k) ? 0 : 2]));
const deckTotal = c => Object.entries(c).reduce((t, [k, n]) => t + n * (k === "pack" ? BASE.length * 4 : WILDK.includes(k) ? 1 : 4), 0);
const deckProblem = (c, players) => !c.pack ? "Add at least one base pack." : deckTotal(c) < players * 8 + 12 ? `Too few cards: need at least ${players * 8 + 12} for ${players} players.` : "";
const deckOut = c => { const o = {}; for (const [k, n] of Object.entries(c)) { if (k === "pack") BASE.forEach(b => (o[b] = n)); else o[k] = n; } return o; }; // pack 3x -> every base card 3x
const loadDeck = pr => { const d = deckDefault(), s = pr.custom || {}; return Object.fromEntries(Object.keys(d).map(k => [k, s[k] ?? d[k]])); }; // ignores old saved per-card keys
const PREF0 = { size: 4, mode: "normal", team: false, blitz: false, custom: null };
const loadPrefs = () => { try { return { ...PREF0, ...JSON.parse(localStorage.getItem("ochoprefs:" + S.me) || "{}") }; } catch { return { ...PREF0 }; } };
const savePrefs = p => { try { localStorage.setItem("ochoprefs:" + S.me, JSON.stringify(p)); } catch {} };
// Team modes (player counts must match TEAM_MODES in ocho-engine.mjs). team is false (free for all) or one of these keys.
const TEAMS = { "2v2": 4, "3v3": 6, "2v2v2": 6 };
const TEAM_HINT = { "2v2": "4 players, 2 teams of 2.", "3v3": "6 players, 2 teams of 3.", "2v2v2": "6 players, 3 teams of 2." };

function gameSettings(type, target) {
  if (type === "imposter") return imposterSettings(S.data.gameTypes.find(x => x.id === type));
  const t = S.data.gameTypes.find(x => x.id === type), pr = loadPrefs();
  let size = target ? 2 : pr.size, mode = pr.mode, team = target ? false : (pr.team === true ? "2v2" : TEAMS[pr.team] ? pr.team : false), blitz = pr.blitz, custom = loadDeck(pr);
  const save = () => savePrefs({ size: target ? pr.size : size, mode, team: target ? pr.team : team, blitz, custom });
  const players = () => (team ? TEAMS[team] : size);
  const hints = { normal: "Colors, numbers and the wild cards.", chaotic: "Adds Dead Red, Blue Ghost, Yellow Thief and Green Poison.", custom: "You decide how many of each card are in the deck." };
  const draw = () => {
    $("#sheet").innerHTML = `<div class="modal"><div class="gtop2"><button class="round" data-back="1" aria-label="Back">&#8249;</button>${cover(type)}<b>${esc(t.name)}</b></div>
      ${target ? "" : `<div class="set-l">Teams</div><div class="seg two"><button data-t="0" class="${!team ? "on" : ""}">Free for all</button><button data-t="1" class="${team ? "on" : ""}">${team || "2v2"}</button></div>`}
      ${target || !team ? "" : `<div class="seg">${Object.keys(TEAMS).map(k => `<button data-tm="${k}" class="${k === team ? "on" : ""}">${k}</button>`).join("")}</div>`}
      ${target || team ? "" : `<div class="set-l">How many players</div><div class="seg">${[2, 3, 4, 5, 6, 7, 8].map(n => `<button data-n="${n}" class="${n === size ? "on" : ""}">${n}</button>`).join("")}</div>`}
      ${team ? `<p class="hint">${TEAM_HINT[team]} Random teams, teammates sit apart and see each other's hands. When one of you wins, you all win.</p>` : ""}
      <div class="set-l">Gamemode</div><div class="seg"><button data-m="normal" class="${mode === "normal" ? "on" : ""}">Normal</button><button data-m="chaotic" class="${mode === "chaotic" ? "on" : ""}">Chaotic</button><button data-m="custom" class="${mode === "custom" ? "on" : ""}">Custom</button></div>
      <p class="hint">${hints[mode]}</p>
      ${mode === "custom" ? `<button class="btn ghost" data-deck="1">Edit deck \u00b7 ${deckTotal(custom)} cards</button>` : ""}
      <div class="set-l">Turn timer</div><div class="seg two"><button data-b="0" class="${!blitz ? "on" : ""}">Normal (30s)</button><button data-b="1" class="${blitz ? "on" : ""}">\u26a1 Blitz (7s)</button></div>
      <button class="btn" data-go="1">Create game</button></div>`;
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

// Custom deck sub-menu: steppers per card; "Confirm" stores the set (it is remembered for next time, and you can change it again whenever you like).
function deckEditor(type, target, start, players) {
  let c = { ...start };
  const back = save => { if (save) { const p = loadPrefs(); savePrefs({ ...p, custom: c }); } gameSettings(type, target); };
  const draw = () => {
    const pbm = deckProblem(c, players);
    $("#sheet").innerHTML = `<div class="modal deck"><div class="gtop2"><button class="round" data-back="1" aria-label="Back">&#8249;</button><b>Custom deck</b><span class="dtotal">${deckTotal(c)} cards</span></div>
      ${DECK_ROWS.map(([title, rows]) => `<div class="set-l">${title}</div>${rows.map(([k, label]) => `<div class="drow">${cardHtml(k === "pack" ? { id: 0, c: "red", k: "9" } : { id: 0, c: DECK_COL[k] || "blue", k }, "sm")}<span>${label}</span><button data-k="${k}" data-d="-1" aria-label="Less">&minus;</button><b>${c[k]}x</b><button data-k="${k}" data-d="1" aria-label="More">+</button></div>`).join("")}`).join("")}
      <div class="deckfoot">${pbm ? `<p class="hint warn">${pbm}</p>` : ""}<div class="two"><button class="btn ghost" data-reset="1">Reset</button><button class="btn" data-ok="1" ${pbm ? "disabled" : ""}>Confirm</button></div></div></div>`;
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
    $("#sheet").innerHTML = `<div class="modal"><div class="gtop2"><button class="round" data-back="1" aria-label="Back">&#8249;</button>${cover("imposter")}<b>${esc(t.name)}</b></div>
      <div class="set-l">Imposters</div><div class="seg">${[1, 2, 3].map(n => `<button data-i="${n}" class="${n === imps ? "on" : ""}">${n}</button>`).join("")}</div>
      <p class="hint">${imps === 1 ? "Needs 3 or more players." : `Needs at least ${imps * 2 + 1} players, so there are always more regular players than imposters.`} The host presses Play when everyone has joined.</p>
      <div class="set-l">Voting</div><div class="seg two"><button data-a="1" class="${anon ? "on" : ""}">Anonymous</button><button data-a="0" class="${!anon ? "on" : ""}">Show who voted</button></div>
      <p class="hint">${anon ? "Everybody only sees how many votes each player got." : "Everybody sees who voted for whom."}</p>
      <button class="btn" data-go="1">Create game</button></div>`;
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