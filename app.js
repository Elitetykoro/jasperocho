const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const S = { stickerBase: "/stickers/", me: localStorage.getItem("me"), data: null, tab: "chat", stickers: [], last: {}, dm: null, pick: null, gameHidden: false, fxGid: null, fxSeq: 0, polledAt: 0, expPoll: 0, pseq: 0, applied: 0 };
const dmKey = (a, b) => [a, b].sort().join("|");
const seenKey = k => "seen:" + S.me + ":" + k;
const lastIn = k => (S.data.dms[k] || []).filter(m => m.from !== S.me).pop()?.ts || 0;
const unread = id => lastIn(dmKey(S.me, id)) > +(localStorage.getItem(seenKey(dmKey(S.me, id))) || 0);
const player = id => S.data?.players.find(p => p.id === id);
const nick = id => player(id)?.nick || "?";
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function fmtTime(ts) {
  const d = new Date(ts), t = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return new Date().toDateString() === d.toDateString() ? t : d.toLocaleDateString([], { day: "numeric", month: "short" }) + " " + t;
}

/* ---------- api ---------- */
async function api(route, body) {
  try {
    const r = await fetch("/api/" + route, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: S.me, ...body }) } : undefined);
    const j = await r.json();
    if (j.error) toast(j.error);
    return j;
  } catch { toast("Connection problem"); return {}; }
}
function toast(t) { const e = $("#toast"); e.textContent = t; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => e.hidden = true, 2200); }

/* ---------- avatars ---------- */
const COLORS = ["#c0553a", "#3a8fc0", "#7a54c0", "#3ab07a", "#c0903a", "#c03a7a", "#5a6ac0"];
function avatar(p, size = 44, cls = "") {
  if (!p) return `<div class="av noav ${cls}" style="width:${size}px;height:${size}px"></div>`;
  if (p.icon) return `<img class="av ${cls}" style="width:${size}px;height:${size}px" src="${String(p.icon).startsWith("data:") ? p.icon : `/api/icon/${p.id}?v=${p.icon}`}" alt="">`;
  const c = COLORS[[...p.id].reduce((a, ch) => a + ch.charCodeAt(0), 0) % COLORS.length];
  return `<div class="av ${cls}" style="width:${size}px;height:${size}px;background:${c};font-size:${size * .42}px">${esc(p.nick[0] || "?").toUpperCase()}</div>`;
}

/* ---------- picker ---------- */
async function showPicker() {
  $("#app").hidden = true; $("#picker").hidden = false;
  const { appName, players } = await (await fetch("/api/players")).json();
  document.title = appName;
  $("#pickList").innerHTML = players.map(p => `<button class="pick" data-id="${p.id}">${avatar({ id: p.id, nick: p.name }, 64)}<span>${esc(p.name)}</span></button>`).join("");
  $("#pickList").onclick = e => { const b = e.target.closest(".pick"); if (b) { S.me = b.dataset.id; localStorage.setItem("me", S.me); start(); } };
}

/* ---------- start / poll ---------- */
async function start() {
  const { appName } = await (await fetch("/api/players")).json();
  $("#picker").hidden = true; $("#app").hidden = false;
  $("#appName").textContent = appName;
  S.last = {}; S.fxGid = null; S.gameHidden = false;
  loadStickers();
  await poll();
  loop();
}
function loop() {
  clearTimeout(S.timer);
  S.timer = setTimeout(async () => { await poll(); loop(); }, S.data?.play ? 1200 : 2500);
}
async function poll() {
  if (!S.me) return;
  const n = ++S.pseq;
  const d = await api("poll?id=" + S.me);
  if (!d.players || n < S.applied) return;
  S.applied = n; S.polledAt = Date.now(); S.data = d;
  render();
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });

/* ---------- render ---------- */
function once(key, val, fn) { const s = JSON.stringify(val); if (S.last[key] !== s) { S.last[key] = s; fn(); } }
function chatUnread() {
  const list = S.data.chat, k = "chatseen:" + S.me, newest = list.length ? list[list.length - 1].ts : 0;
  const seen = localStorage.getItem(k);
  if (seen === null) { localStorage.setItem(k, newest); return 0; }
  if (S.tab === "chat") { if (newest > +seen) localStorage.setItem(k, newest); return 0; }
  return list.filter(c => c.from !== S.me && c.ts > +seen).length;
}
function setBadge(tab, n) {
  const b = document.querySelector(`.tabs [data-tab="${tab}"] .badge`);
  b.hidden = !n; b.textContent = n > 99 ? "99+" : n;
}
function render() {
  const d = S.data, me = player(S.me);
  if (!me) return;
  once("hdr", [me, d.online.length], () => {
    $("#profileBtn").innerHTML = avatar(me, 42);
    $("#memberCount").textContent = d.players.length + " Members";
    $("#onlineLbl").textContent = `ONLINE (${d.online.length})`;
  });
  setBadge("chat", chatUnread());
  setBadge("games", d.games.filter(g => !g.started && !g.done).length);
  setBadge("dms", d.players.filter(p => p.id !== S.me && unread(p.id)).length);
  once("chat", [d.chat, d.players], renderChat);
  once("games", [d.games, d.players], renderGames);
  once("online", [d.online, d.players, d.dms], renderOnline);
  once("dms", [d.dms, d.players], renderDms);
  once("dm", [S.dm, d.dms, d.players], () => { if (S.dm) renderDM(); });

  const pl = d.play;
  if (pl && S.fxGid !== pl.gid) { S.fxGid = pl.gid; resetTable(); S.fxSeq = pl.fx?.seq || 0; S.lastSeq = pl.last?.seq || 0; S.gameHidden = false; S.sel = null; }
  if (pl?.status === "done") S.gameHidden = false;
  if (!pl) { S.fxGid = null; S.pick = null; }
  const { now, ...pk } = pl || {};
  once("play", [pk, S.gameHidden, S.pick, S.endStage, S.sel], renderGame);
  chatFx();
}

function renderChat() {
  const el = $("#chatList"), d = S.data;
  const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80 || !el.children.length;
  el.innerHTML = d.chat.map(c => {
    if (c.type === "result") {
      const w = player(c.winner);
      return `<div class="result"><div class="top"><h3>${esc(w?.nick)} won</h3><div class="row">${c.players.map(id => { const p = player(id); return `<div class="p ${id === c.winner ? "w" : ""}">${avatar(p, 64, id === c.winner ? "ring" : "")}<span>${p?.wins ?? 0}<br>WINS</span></div>`; }).join("")}</div><div class="game">${esc(c.game)}</div></div><button class="review" data-review="${c.id}">REVIEW</button></div>`;
    }
    const p = player(c.from);
    if (c.system) return `<div class="sys">${esc(p?.nick)} ${esc(c.text)}</div>`;
    const mine = c.from === S.me;
    const body = c.type === "sticker" ? `<img class="stk" src="${S.stickerBase}${encodeURIComponent(c.sticker)}" alt="" onerror="stkErr(this)">` : `<div class="bubble">${esc(c.text)}</div>`;
    return `<div class="msg ${mine ? "me" : ""}">${avatar(p, 34)}<div class="col"><div class="who"><b>${mine ? "You" : esc(p?.nick)}</b><time>${fmtTime(c.ts)}</time></div>${body}</div></div>`;
  }).join("");
  if (nearBottom) { el.scrollTop = el.scrollHeight; el.querySelectorAll("img").forEach(i => i.addEventListener("load", () => el.scrollTop = el.scrollHeight)); }
}

function renderGames() {
  const d = S.data;
  const list = d.games.filter(g => !g.done);
  $("#gamesEmpty").hidden = list.length > 0;
  $("#gamesList").innerHTML = list.map(g => {
    const inGame = g.players.includes(S.me), host = g.host === S.me && !g.started;
    const slots = Array.from({ length: g.slots }, (_, i) => { const p = player(g.players[i]); return `<div class="slot">${avatar(p, 52)}<span>${p ? esc(p.nick) : ""}</span></div>`; }).join("");
    const label = g.invited ? `1v1 vs ${esc(nick(g.invited))}` : `${g.players.length}/${g.slots}`;
    const btn = g.started
      ? (inGame ? `<button class="btn" data-resume="1">${g.done ? "View result" : "Resume game"}</button>` : `<div class="inprog">In progress</div>`)
      : (inGame ? `<button class="btn ghost" data-leave="${g.gid}">Leave</button>` : `<button class="btn" data-join="${g.gid}">Join</button>`);
    return `<div class="game-card">${host ? `<button class="x" data-cancel="${g.gid}" aria-label="Remove game"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ""}<div class="gh ${host ? "hx" : ""}"><span class="gn">${esc(g.name)}</span><span class="gs">${label}</span></div><div class="slots">${slots}</div>${btn}</div>`;
  }).join("");
}

function renderOnline() {
  const d = S.data, list = d.players.filter(p => d.online.includes(p.id));
  const row = p => `<button class="prow" data-p="${p.id}">${avatar(p, 50)}<div class="nm">${esc(p.nick)}${p.id === S.me ? ' <span class="real">(you)</span>' : ""}</div>${p.id !== S.me && unread(p.id) ? '<span class="dot"></span>' : ""}</button>`;
  $("#onlineList").innerHTML = list.length ? list.map(row).join("") : `<div class="none-online">Nobody online</div>`;
}

function renderDms() {
  const d = S.data;
  const th = Object.entries(d.dms).map(([k, l]) => ({ id: k.split("|").find(x => x !== S.me), last: l[l.length - 1] }))
    .filter(t => t.id && t.last && player(t.id)).sort((a, b) => b.last.ts - a.last.ts);
  $("#dmsEmpty").hidden = th.length > 0;
  $("#dmsList").innerHTML = th.map(t => {
    const p = player(t.id), l = t.last;
    const prev = l.system ? `${l.from === S.me ? "You" : p.nick} ${l.text}` : (l.from === S.me ? "You: " : "") + l.text;
    return `<button class="prow dmrow" data-p="${t.id}">${avatar(p, 50)}<div class="dmtxt"><div class="nm">${esc(p.nick)}</div><div class="prev">${esc(prev)}</div></div><div class="dmside"><time>${fmtTime(l.ts)}</time>${unread(t.id) ? '<span class="dot"></span>' : ""}</div></button>`;
  }).join("");
}

/* ---------- tabs ---------- */
document.querySelector(".tabs").onclick = e => { const b = e.target.closest("button"); if (b) setTab(b.dataset.tab); };
function setTab(t) {
  S.tab = t;
  document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === t));
  document.querySelectorAll(".tab").forEach(s => s.classList.toggle("on", s.id === "tab-" + t));
  if (t === "chat") { const el = $("#chatList"); el.scrollTop = el.scrollHeight; }
  if (S.data) render();
}

/* ---------- stickers ---------- */
// Netlify: build-stickers.js writes /stickers.json. Local preview (Live Server): read Assets/General/Stickers directly.
window.stkErr = i => { if (i.dataset.f) return; i.dataset.f = 1; i.src = i.getAttribute("src").replace("/stickers/", "/Assets/General/Stickers/"); };
async function loadStickers() {
  const ok = (l, base) => { S.stickers = l; if (base) S.stickerBase = base; renderStickers(); };
  try { const r = await fetch("/stickers.json"); if (r.ok && (r.headers.get("content-type") || "").includes("json")) return ok(await r.json()); } catch {}
  const base = "/Assets/General/Stickers/", img = /\.(png|webp|gif|jpe?g)$/i;
  try {
    const t = await (await fetch(base)).text();
    const l = [...new Set([...t.matchAll(/href="([^"]+)"/g)].map(m => decodeURIComponent(m[1].split("/").pop())).filter(f => img.test(f)))];
    if (l.length) return ok(l, base);
  } catch {}
  const found = await Promise.all(Array.from({ length: 40 }, (_, i) => new Promise(res => { const im = new Image(); im.onload = () => res(i + 1 + ".png"); im.onerror = () => res(null); im.src = base + (i + 1) + ".png"; })));
  ok(found.filter(Boolean), base);
}

/* ---------- chat input ---------- */
const input = $("#msgInput");
input.oninput = () => $("#sendBtn").classList.toggle("ready", !!input.value.trim());
input.onkeydown = e => { if (e.key === "Enter") sendMsg(); };
$("#sendBtn").onclick = sendMsg;
async function sendMsg() {
  const text = input.value.trim(); if (!text) return;
  input.value = ""; input.oninput();
  await api("chat", { text }); poll();
}
$("#stickerBtn").onclick = () => { const m = $("#stickerMenu"); m.hidden = !m.hidden; };
const HEART = '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.6-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.4-7 10-7 10Z"/></svg>';
const favKey = () => "fav:" + S.me;
const getFavs = () => { try { return JSON.parse(localStorage.getItem(favKey()) || "[]"); } catch { return []; } };
function toggleFav(f) { const l = getFavs(), i = l.indexOf(f); if (i < 0) l.push(f); else l.splice(i, 1); localStorage.setItem(favKey(), JSON.stringify(l)); }
function renderStickers() {
  const fav = new Set(getFavs()), list = [...S.stickers.filter(f => fav.has(f)), ...S.stickers.filter(f => !fav.has(f))];
  const html = list.length
    ? list.map(f => `<div class="stk${fav.has(f) ? " fav" : ""}" data-s="${esc(f)}"><img src="${S.stickerBase}${encodeURIComponent(f)}" alt="" onerror="stkErr(this)"><span class="heart" data-fav="${esc(f)}" role="button" aria-label="Favorite">${HEART}</span></div>`).join("")
    : `<div class="none">No stickers yet. Add PNGs to Assets/General/Stickers.</div>`;
  $("#stickerMenu").innerHTML = html;
  if ($("#gcMenu")) $("#gcMenu").innerHTML = html;
}
// heart toggles a favourite (menu stays open); tapping the sticker sends it
const stickerClick = after => async e => {
  const h = e.target.closest("[data-fav]");
  if (h) { toggleFav(h.dataset.fav); return renderStickers(); }
  const b = e.target.closest("[data-s]"); if (!b) return;
  $("#stickerMenu").hidden = true; after && after();
  await api("chat", { sticker: b.dataset.s }); poll();
};
$("#stickerMenu").onclick = stickerClick();
$("#chatList").onclick = e => {
  const b = e.target.closest("[data-review]"); if (!b) return;
  const c = S.data.chat.find(x => x.id === b.dataset.review); if (!c) return;
  const ids = [c.winner, ...c.players.filter(id => id !== c.winner)];
  openSheet(`<div class="endwrap">${sceneInner(ids, c.winner, c.left)}<small>Tap to close</small></div>`, "center");
  $("#sheet").onclick = closeSheet;
};

/* ---------- games tab ---------- */
$("#gamesList").onclick = async e => {
  const j = e.target.closest("[data-join]"), l = e.target.closest("[data-leave]"), c = e.target.closest("[data-cancel]");
  if (e.target.closest("[data-resume]")) { S.gameHidden = false; S.last.play = null; render(); return; }
  if (j) await api("game/join", { gid: j.dataset.join });
  if (l) await api("game/leave", {});
  if (c) await api("game/cancel", { gid: c.dataset.cancel });
  if (j || l || c) poll();
};
$("#createGameBtn").onclick = () => openNewGame();
$("#newGameBtn").onclick = () => openNewGame();

function openSheet(html, mode) {
  const o = $("#sheet");
  o.className = "overlay" + (mode === true ? " full" : mode === "center" ? " center" : "");
  o.innerHTML = html; o.hidden = false;
  o.onclick = e => { if (e.target === o && mode !== true) closeSheet(); };
}
const closeSheet = () => { $("#sheet").hidden = true; $("#sheet").innerHTML = ""; S.dm = null; };

/* cover art: Assets/games/Ocho/Cover.png (falls back to /Assets when served without the build step) */
window.cardErr = img => {
  // Tries every likely folder/case combination, then gives up and shows the plain CSS card.
  if (!img.dataset.r) img.dataset.r = img.getAttribute("src").replace(/^\/games\//, "");
  const r = img.dataset.r, k = +(img.dataset.k || 0);
  const lowFirst = r.replace(/^[^/]+/, m => m.toLowerCase());
  const tries = [];
  for (const pre of ["/Assets/Games/", "/Assets/games/", "/games/"]) for (const v of [r, lowFirst, r.toLowerCase()]) tries.push(pre + v);
  const next = tries.filter(t => t !== img.getAttribute("src"))[k];
  if (!next) return img.remove();
  img.dataset.k = k + 1; img.src = next;
};
const cover = id => `<span class="cover"><img src="/games/${id === "ocho" ? "Ocho" : esc(id)}/Cover.png" alt="" onerror="cardErr(this)"></span>`;

function openNewGame(target) {
  const types = S.data.gameTypes;
  openSheet(`<div class="modal"><div class="sheet-title">${target ? "Challenge to 1v1" : "Choose a game"}</div>${types.map(t => `<button class="gt" data-t="${t.id}">${cover(t.id)}<span><b>${esc(t.name)}</b><small>${esc(t.desc || "")}</small></span></button>`).join("")}</div>`, "center");
  $("#sheet").onclick = e => {
    if (e.target === $("#sheet")) return closeSheet();
    const b = e.target.closest("[data-t]"); if (b) gameSettings(b.dataset.t, target);
  };
}
function gameSettings(type, target) {
  const t = S.data.gameTypes.find(x => x.id === type);
  let size = target ? 2 : 4, mode = "normal";
  const draw = () => {
    $("#sheet").innerHTML = `<div class="modal"><div class="gtop2"><button class="round" data-back="1" aria-label="Back">&#8249;</button>${cover(type)}<b>${esc(t.name)}</b></div>
      ${target ? "" : `<div class="set-l">How many players</div><div class="seg">${[2, 3, 4, 5, 6, 7, 8].map(n => `<button data-n="${n}" class="${n === size ? "on" : ""}">${n}</button>`).join("")}</div>`}
      <div class="set-l">Gamemode</div><div class="seg two"><button data-m="normal" class="${mode === "normal" ? "on" : ""}">Normal</button><button data-m="chaotic" class="${mode === "chaotic" ? "on" : ""}">Chaotic</button></div>
      <p class="hint">${mode === "chaotic" ? "Adds Dead Red, Blue Ghost, Yellow Thief and Green Poison." : "Colors, numbers and the wild cards."}</p>
      <button class="btn" data-go="1">Create game</button></div>`;
  };
  draw();
  $("#sheet").onclick = async e => {
    if (e.target === $("#sheet")) return closeSheet();
    const n = e.target.closest("[data-n]"), m = e.target.closest("[data-m]");
    if (e.target.closest("[data-back]")) return openNewGame(target);
    if (n) { size = +n.dataset.n; return draw(); }
    if (m) { mode = m.dataset.m; return draw(); }
    if (e.target.closest("[data-go]")) {
      closeSheet();
      const r = await api("game/create", { type, mode, size, target });
      if (!r.error) { await poll(); setTab("games"); }
    }
  };
}

/* ---------- online + dms -> player popup / thread ---------- */
$("#onlineList").onclick = e => { const b = e.target.closest("[data-p]"); if (b) openPlayer(b.dataset.p); };
$("#dmsList").onclick = e => { const b = e.target.closest("[data-p]"); if (b) openDM(b.dataset.p); };
function openPlayer(id) {
  const p = player(id), self = id === S.me;
  openSheet(`<div class="panel">${avatar(p, 110)}<div class="nm">${esc(p.nick)}</div><div class="real">${esc(p.name)}</div><div class="stat"><b>${p.wins}</b><span>WINS</span></div>${self ? "" : `<button class="btn" id="msgBtn">Message</button>`}</div>`);
  $("#sheet").onclick = e => { if (e.target === $("#sheet")) closeSheet(); };
  const c = $("#msgBtn"); if (c) c.onclick = () => openDM(id);
}
function openDM(id) {
  const p = player(id);
  openSheet(`<div class="profile dm"><div class="bar"><button class="round" id="dBack" aria-label="Back">&#8249;</button>${avatar(p, 36)}<span>${esc(p.nick)}</span></div>
    <div id="dmList"></div>
    <div class="composer"><button class="ico" id="dGame" aria-label="Challenge to 1v1"><svg viewBox="0 0 24 24"><path d="M6 8h12a4 4 0 0 1 3.9 4.9l-.8 3.6a2.5 2.5 0 0 1-4.2 1.2L15 16H9l-1.9 1.7a2.5 2.5 0 0 1-4.2-1.2l-.8-3.6A4 4 0 0 1 6 8Z"/><path d="M8 10.5v3M6.5 12h3"/><circle cx="15.5" cy="11.5" r=".6"/><circle cx="17.5" cy="13" r=".6"/></svg></button>
    <input id="dInput" type="text" placeholder="Say hello..." maxlength="500" autocomplete="off" enterkeyhint="send">
    <button class="ico send" id="dSend" aria-label="Send"><svg viewBox="0 0 24 24"><path d="M3 11.5 21 3l-8.5 18-2.2-7.3L3 11.5Z"/></svg></button></div></div>`, true);
  S.dm = id;
  $("#dBack").onclick = closeSheet;
  $("#dGame").onclick = () => { const k = id; closeSheet(); openNewGame(k); };
  const inp = $("#dInput");
  inp.oninput = () => $("#dSend").classList.toggle("ready", !!inp.value.trim());
  const send = async () => {
    const text = inp.value.trim(); if (!text) return;
    inp.value = ""; inp.oninput();
    await api("dm", { to: id, text }); poll();
  };
  inp.onkeydown = e => { if (e.key === "Enter") send(); };
  $("#dSend").onclick = send;
  renderDM();
}
function renderDM() {
  const id = S.dm, el = $("#dmList"); if (!el) return;
  const k = dmKey(S.me, id), msgs = S.data.dms[k] || [];
  const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80 || !el.children.length;
  el.innerHTML = msgs.length ? msgs.map(m => {
    if (m.system) return `<div class="sys">${esc(nick(m.from))} ${esc(m.text)}</div>`;
    const mine = m.from === S.me;
    return `<div class="msg ${mine ? "me" : ""}">${mine ? "" : avatar(player(m.from), 34)}<div class="col"><div class="bubble">${esc(m.text)}</div><time class="t">${fmtTime(m.ts)}</time></div></div>`;
  }).join("") : `<div class="sys">No messages yet. Use the game icon to challenge ${esc(nick(id))} to a 1v1.</div>`;
  if (near) el.scrollTop = el.scrollHeight;
  localStorage.setItem(seenKey(k), Date.now());
}

/* ---------- own profile ---------- */
$("#profileBtn").onclick = openProfile;
function openProfile() {
  const me = player(S.me);
  openSheet(`<div class="profile"><div class="bar"><button class="round" id="pBack" aria-label="Back">&#8249;</button>Profile</div>
    <div class="pbody"><div class="avwrap" id="avWrap">${avatar(me, 140)}<button class="cam" id="camBtn" aria-label="Change icon"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-2h6l2 2h3v11H4V8Z"/><circle cx="12" cy="13" r="3.5"/></svg></button></div>
    <div class="nickrow"><input id="nickInput" value="${esc(me.nick)}" maxlength="20" aria-label="Nickname"><button class="btn" id="saveNick">Save</button></div>
    <div class="real">${esc(me.name)}</div>
    <div class="stat"><b>${me.wins}</b><span>WINS</span></div>
    <button class="link" id="switchBtn">Not you? Switch player</button></div></div>`, true);
  $("#pBack").onclick = closeSheet;
  $("#camBtn").onclick = () => $("#fileInput").click();
  $("#saveNick").onclick = async () => { await api("profile", { nick: $("#nickInput").value }); await poll(); toast("Saved"); };
  $("#switchBtn").onclick = () => { closeSheet(); clearTimeout(S.timer); localStorage.removeItem("me"); S.me = null; $("#game").hidden = true; showPicker(); };
}
$("#fileInput").onchange = async e => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  const img = new Image();
  img.onload = async () => {
    const n = 256, c = document.createElement("canvas"); c.width = c.height = n;
    const s = Math.min(img.width, img.height);
    c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, n, n);
    await api("profile", { icon: c.toDataURL("image/jpeg", .85) });
    await poll();
    if (!$("#sheet").hidden && $("#avWrap")) $("#avWrap").firstElementChild.outerHTML = avatar(player(S.me), 140);
    URL.revokeObjectURL(img.src);
  };
  img.src = URL.createObjectURL(f);
};

/* ================= OCHO ================= */
const CN = { skip: "Skip", reverse: "Reverse", draw2: "Draw Two", draw4: "Draw Four", xray: "XRay", shield: "Shield", deadred: "Dead Red", ghost: "Ghost", thief: "Thief", poison: "Poison" };
const SYM = { skip: "\u2298", reverse: "\u21C4", draw2: "+2", draw4: "+4", xray: "X-Ray", shield: "Shield", deadred: "Dead Red", ghost: "Ghost", thief: "Thief", poison: "Poison" };
const CHAOS = ["deadred", "ghost", "thief", "poison"];
const isWildFolder = c => c.c === "wild" || CHAOS.includes(c.k);
const cardSrc = c => `/games/Ocho/${isWildFolder(c) ? "Wild" : cap(c.c)}/${encodeURIComponent(CN[c.k] || c.k)}.png`;
const cardName = c => (isWildFolder(c) ? "" : cap(c.c) + " ") + (CN[c.k] || c.k);
const cardHtml = (c, cls = "", attrs = "") => `<div class="card c-${c.c} ${cls}" ${attrs}>${S.bgSrc ? `<img class="cbg" src="${S.bgSrc}" alt="">` : ""}<div class="face"><span class="${String(SYM[c.k] || c.k).length > 2 ? "w" : ""}">${SYM[c.k] || c.k}</span></div><img class="art" src="${cardSrc(c)}" alt="" onload="this.parentNode.classList.add('ok')" onerror="cardErr(this)"></div>`;

function lastText(l) {
  if (!l) return "";
  const n = nick(l.pid);
  if (l.type === "play") return `${n} played ${cardName(l.card)}`;
  if (l.type === "timeout") return `${n} ran out of time and drew ${l.n}`;
  return `${n} drew ${l.n} card${l.n > 1 ? "s" : ""}`;
}

const tmHtml = on => `<div class="tm ${on ? "" : "off"}">${on ? '<i class="tbar"></i>' : ""}</div>`;
const backHtml = () => `<div class="card back ${S.bgSrc ? "ok" : ""}">${S.bgSrc ? `<img class="cbg" src="${S.bgSrc}" alt="">` : ""}<span>Ocho</span></div>`;
// Opponent hands: real 64x128 card backs, overlapped, hanging from the top so only their lower half shows.
const fanHtml = (n, bw) => {
  const show = Math.min(n, 14), st = show > 1 ? Math.max(3, Math.min(18, (bw - 66) / (show - 1))) : 0, w = 64 + (show - 1) * st;
  return `<div class="fan" style="width:${Math.max(w, 64)}px">${Array.from({ length: show }, (_, i) => `<div class="fc" style="left:${i * st}px">${backHtml()}</div>`).join("")}</div>`;
};
const RC = ["green", "yellow", "red", "blue"];
function sceneInner(ids, winner, left) {
  const n = ids.length;
  return `<div class="won">${esc(nick(winner))} won!</div><div class="fanres">${ids.map((id, i) => `<div class="rc ${id === winner ? "win" : "c-" + RC[i % 4]}" style="--r:${((i - (n - 1) / 2) * 7).toFixed(1)}deg"><b>${esc(nick(id))}</b>${avatar(player(id), 44)}${left ? `<em>${id === winner ? "0" : "-" + (left[id] ?? "?")}</em>` : ""}${id === winner ? '<u class="medal">&#9733;</u>' : ""}</div>`).join("")}</div>`;
}
function endHtml(p) {
  const ids = [p.winner, ...p.order.map(o => o.id).filter(id => id !== p.winner)], n = ids.length;
  const left = id => p.order.find(o => o.id === id)?.count ?? 0;
  if (S.endStage === 0) return `<div class="endwrap" data-next="1">${sceneInner(ids, p.winner, Object.fromEntries(p.order.map(o => [o.id, o.count])))}<small>Tap to continue</small></div>`;
  return `<div class="gover"><div class="modal res"><button class="xclose" id="gClose" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19"/></svg></button><div class="rtitle">${esc(nick(p.winner))} won</div><div class="rrow">${p.order.map(o => `<div class="rp ${o.id === p.winner ? "w" : ""}">${avatar(player(o.id), 64, o.id === p.winner ? "ring" : "")}<b>${player(o.id)?.wins ?? 0}</b><span>WINS</span></div>`).join("")}</div></div></div>`;
}

/* ---- table: the shell is built once, then everything is updated in place (no innerHTML rebuilds = no flicker/lag) ---- */
const gshell = () => `<div class="gtop"><button class="round" id="gMin" aria-label="Minimize">&#8249;</button><b id="gTitle"></b><small class="ver">build 10</small><button class="round" id="gChatBtn" aria-label="Chat"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4V5Z"/></svg></button><span class="gdir" id="gDir" title="Direction"></span></div>
<div class="stage" id="stage"><div id="seats"></div><div class="center"><div class="pend" id="pend">+2</div><div class="piles"><button class="pile" id="drawPile" aria-label="Draw card">${backHtml()}</button><div class="pilebox" id="pilebox"></div></div><div class="status" id="status"></div><div class="gline" id="gline"></div></div></div>
<div class="mine-area"><div class="hand" id="hand"></div><div class="me" id="me"><div class="tmw"></div><div class="avw"></div><span class="mn"></span></div></div>
<div id="govs"></div>`;
function resetTable() { $("#gBody").innerHTML = ""; S.hEls = new Map(); S.pEls = new Map(); S.sEls = new Map(); S.opt = null; S.myFlown = null; }

// Played cards land with a small, fixed (per card) offset + tilt so the pile looks real and the animation target is exact.
const slot = id => ({ rot: ((id * 37) % 23) - 11, dx: ((id * 17) % 15) - 7, dy: ((id * 29) % 15) - 7 });
function pileTarget(id) { const r = $("#pilebox").getBoundingClientRect(), s = slot(id); return { left: r.left + s.dx, top: r.top + s.dy, width: r.width, height: r.height }; }

// Everyone sits on an even ring: you are at the bottom, the others are spread clockwise at equal angles.
function seatXY(j, n, rx) { const a = Math.PI / 2 + j * 2 * Math.PI / n; return [rx * Math.cos(a), 37 * Math.sin(a)]; }
function updSeats(p, opps, live) {
  const k = opps.length, n = k + 1, W = Math.min(innerWidth, 520);
  const bw = Math.max(64, Math.min(120, Math.floor(W / (k <= 3 ? 3.6 : 4.2)))), rx = Math.max(0, W / 2 - bw / 2 - 6);
  const host = $("#seats"), keep = new Set();
  opps.forEach((o, i) => {
    keep.add(o.id);
    let el = S.sEls.get(o.id);
    if (!el) {
      el = document.createElement("div"); el.className = "seat"; el.dataset.pid = o.id;
      el.innerHTML = `<div class="fanw"></div><div class="tmw"></div><div class="avw"><span class="avs"></span><span class="cnt"></span><i class="psn" hidden></i></div><span class="nm2"></span><div class="rev"></div>`;
      host.appendChild(el); S.sEls.set(o.id, el);
    }
    const [x, y] = seatXY(i + 1, n, rx);
    el.style.width = bw + "px"; el.style.left = `calc(50% + ${x.toFixed(1)}px)`; el.style.top = `${(50 + y).toFixed(1)}%`;
    const on = live && o.id === p.turn;
    el.classList.toggle("turn", on);
    if (el._on !== on) { el._on = on; el.querySelector(".tmw").innerHTML = tmHtml(on); }
    if (el._cnt !== o.count || el._bw !== bw) { el._cnt = o.count; el._bw = bw; el.querySelector(".fanw").innerHTML = fanHtml(o.count, bw); el.querySelector(".cnt").textContent = o.count; }
    const pl = player(o.id), avk = pl.id + "|" + pl.icon + "|" + pl.nick;
    if (el._av !== avk) { el._av = avk; el.querySelector(".avs").innerHTML = avatar(pl, 40); el.querySelector(".nm2").textContent = pl.nick; }
    const ps = el.querySelector(".psn"); ps.hidden = !o.poison; if (o.poison) ps.innerHTML = "&#9760; " + o.poison;
    const rv = p.reveals[o.id], rk = rv ? rv.id : 0;
    if (el._rv !== rk) { el._rv = rk; el.querySelector(".rev").innerHTML = rv ? cardHtml(rv, "sm") : ""; }
  });
  for (const [id, el] of S.sEls) if (!keep.has(id)) { el.remove(); S.sEls.delete(id); }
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
  const h = p.hand, cut = Math.ceil(h.length / 2), rows = h.length > 10 ? [h.slice(0, cut), h.slice(cut)] : [h], W = Math.min(innerWidth, 520) - 20, host = $("#hand"), keep = new Set();
  while (host.children.length < rows.length) { const r = document.createElement("div"); r.className = "hrow"; host.appendChild(r); }
  while (host.children.length > rows.length) host.lastChild.remove();
  rows.forEach((r, ri) => {
    const rowEl = host.children[ri], step = r.length > 1 ? Math.min(56, (W - 64) / (r.length - 1)) : 0;
    r.forEach((c, i) => {
      keep.add(c.id);
      let el = S.hEls.get(c.id);
      if (!el) { const t = document.createElement("div"); t.innerHTML = cardHtml(c, "", `data-c="${c.id}"`); el = t.firstChild; S.hEls.set(c.id, el); }
      if (rowEl.children[i] !== el) rowEl.insertBefore(el, rowEl.children[i] || null);
      el.style.marginLeft = (i ? step - 64 : 0) + "px";
      el.classList.toggle("no", myTurn && !p.playable.includes(c.id));
      el.classList.toggle("sel", c.id === S.sel);
    });
  });
  for (const [id, el] of S.hEls) if (!keep.has(id)) { el.remove(); S.hEls.delete(id); }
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
  $("#govs").innerHTML = `${S.pick ? `<div class="gover" data-col=""><div class="pick4">${["red", "yellow", "green", "blue"].map(c => `<button class="c-${c}" data-col="${c}" aria-label="${c}"></button>`).join("")}<div class="pcard">${cardHtml(p.hand.find(x => x.id === S.pick) || p.top)}</div></div><div class="sheet-title">Pick a color</div></div>` : ""}${p.status === "done" ? endHtml(p) : ""}`;
}

function renderGame() {
  const p = S.data?.play, g = $("#game");
  if (!p || S.gameHidden) { g.hidden = true; return; }
  g.hidden = false;
  if (!$("#stage")) { resetTable(); $("#gBody").innerHTML = gshell(); S.ovKey = null; }
  const live = p.status === "play", myTurn = live && p.turn === S.me;
  const mi = Math.max(0, p.order.findIndex(o => o.id === S.me));
  const opps = [...p.order.slice(mi + 1), ...p.order.slice(0, mi)];
  if (!myTurn || !p.playable.includes(S.sel)) S.sel = null;
  if (p.status === "done" && S.endGid !== p.gid) {
    S.endGid = p.gid; S.endStage = 0; clearTimeout(S.endT);
    S.endT = setTimeout(() => { if (S.endStage === 0) { S.endStage = 1; renderGame(); } }, 3500);
  }
  $("#gTitle").textContent = p.chaotic ? "Ocho Chaotic" : "Ocho";
  $("#gDir").innerHTML = p.dir > 0 ? "&#8635;" : "&#8634;";
  updSeats(p, opps, live);
  updPile(p);
  const pend = $("#pend"); pend.textContent = "+" + p.pending; pend.style.visibility = p.pending ? "visible" : "hidden";
  $("#drawPile").classList.toggle("can", myTurn);
  const st = $("#status");
  st.textContent = !live ? "" : myTurn ? (p.pending ? `Stack a +2 / +4, play a Shield, or take ${p.pending}` : "Your turn") : `${nick(p.turn)}'s turn`;
  st.classList.toggle("mine", myTurn);
  $("#gline").textContent = lastText(p.last);
  updHand(p, myTurn);
  updMe(myTurn, p.order[mi]?.poison);
  updOverlays(p);
  runFx(p);
  animLast(p);
}

$("#game").onclick = e => {
  const p = S.data?.play; if (!p) return;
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
  if (e.target.closest("#drawPile")) return myTurn ? gameAct({ type: "draw" }) : toast("Not your turn");
  const cd = e.target.closest("#hand [data-c]");
  if (cd) {
    if (!myTurn) return toast("Not your turn");
    const c = p.hand.find(x => x.id === +cd.dataset.c);
    if (!c || !p.playable.includes(c.id)) return toast("You can't play that card");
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
  S.opt = { id, el: fly(cardHtml(c), from, pileTarget(id), 0, null, slot(id).rot, true) };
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
  document.querySelectorAll(".tbar").forEach(b => { const f = Math.max(0, Math.min(1, rem / 30000)); b.style.width = f * 100 + "%"; b.style.background = `hsl(${Math.round(f * 125)} 75% 48%)`; });
  if (rem <= 0 && Date.now() - S.expPoll > 1500) { S.expPoll = Date.now(); poll(); }
}, 250);

/* card animations: a card arcs between a hand and the piles (all cards are the same size) */
const mid = r => [r.left + r.width / 2, r.top + r.height / 2];
function fly(html, from, to, delay = 0, onDone, rot = 0, keep = false) {
  const el = document.createElement("div"); el.className = "fly"; el.innerHTML = html;
  const [fx, fy] = mid(from), [tx, ty] = mid(to), dx = tx - fx, dy = ty - fy, mr = (Math.random() - .5) * 10;
  el.style.left = fx - 32 + "px"; el.style.top = fy - 64 + "px";
  $("#game").appendChild(el);
  const end = `translate(${dx}px,${dy}px) rotate(${rot}deg) scale(1)`;
  const a = el.animate([
    { transform: "translate(0,0) rotate(0deg) scale(1)", offset: 0 },
    { transform: `translate(${dx * .5}px,${dy * .5 - 22}px) rotate(${mr}deg) scale(1.08)`, offset: .5 },
    { transform: end, offset: 1 },
  ], { duration: 400, delay, easing: "cubic-bezier(.3,.1,.2,1)", fill: "both" });
  // keep=true: the card stays exactly on the pile until the real pile card takes over (no gap while the server answers)
  a.onfinish = keep ? () => { el.style.transform = end; a.cancel(); } : () => { el.remove(); onDone && onDone(); };
  return el;
}
const seatRect = pid => (pid === S.me ? $("#hand") : $(`.seat[data-pid="${pid}"] .fan`))?.getBoundingClientRect();
function animLast(p) {
  const l = p.last; if (!l || l.seq <= S.lastSeq) return;
  S.lastSeq = l.seq;
  const seat = seatRect(l.pid), pile = $("#drawPile .card")?.getBoundingClientRect();
  if (l.type === "play") {
    if (l.pid === S.me && S.myFlown === l.card.id) { S.myFlown = null; return; } // already flew when tapped
    const topEl = S.pileTop;
    if (seat && topEl) { topEl.style.visibility = "hidden"; fly(cardHtml(l.card), seat, pileTarget(l.card.id), 0, () => { topEl.style.visibility = ""; }, slot(l.card.id).rot); }
  } else if (pile && seat) for (let i = 0; i < Math.min(l.n, 4); i++) fly(backHtml(), pile, seat, i * 110);
}

/* special cards: no pop-ups. Only the Blue Ghost tie-break wheel is shown, because it decides who loses */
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
  const show = (i, final) => { w.innerHTML = `<div class="modal center-t"><div class="sheet-title">Blue Ghost picks...</div>${avatar(player(ids[i]), 96, final ? "ring" : "")}<div class="nm">${esc(nick(ids[i]))}</div></div>`; };
  const step = () => {
    show((start + k) % n, k === total);
    if (k++ < total) return setTimeout(step, 60 + k * 9);
    setTimeout(() => { w.hidden = true; }, 1000);
  };
  step();
}

/* in-game chat: the panel is opened from the top bar; incoming messages float over the sender's seat and never take taps */
function toggleGChat(force) {
  const c = $("#gcomp"), open = force !== undefined ? force : c.hidden;
  c.hidden = !open; if (!open) $("#gcMenu").hidden = true;
}
async function sendG() {
  const i = $("#gcIn"), text = i.value.trim(); if (!text) return;
  i.value = "";
  await api("chat", { text }); poll();
}
$("#gcIn").onkeydown = e => { if (e.key === "Enter") sendG(); };
$("#gcSend").onclick = sendG;
$("#gcStk").onclick = () => { const m = $("#gcMenu"); m.hidden = !m.hidden; };
$("#gcMenu").onclick = stickerClick(() => toggleGChat(false));
function spawnBubble(c) {
  const mine = c.from === S.me, a = mine ? $("#me .avw") : $(`.seat[data-pid="${c.from}"] .avw`), r = a?.getBoundingClientRect();
  if (!r) return;
  const b = document.createElement("div"); b.className = "gb " + (mine ? "mine" : "opp");
  b.innerHTML = `<div class="gbi">${c.type === "sticker" ? `<img src="${S.stickerBase}${encodeURIComponent(c.sticker)}" alt="" onerror="stkErr(this)">` : esc(String(c.text).slice(0, 80))}</div>`;
  if (mine) { b.style.left = r.right + 10 + "px"; b.style.top = r.top - 36 + "px"; } // beside my avatar, clear of my cards
  else { b.style.left = r.left + r.width / 2 + "px"; b.style.top = r.top - 6 + "px"; }
  $("#gchat").appendChild(b); setTimeout(() => b.remove(), 4200);
}
function chatFx() {
  const ch = S.data?.chat || [], p = S.data?.play, latest = ch.length ? ch[ch.length - 1].id : null;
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

/* ---------- boot ---------- */
S.me && /^[\w-]+$/.test(S.me) ? start() : showPicker();