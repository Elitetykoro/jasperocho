/* ---------- picker ---------- */
// Profile icons on the picker: uses the icons cached from the last poll, otherwise tries the icon endpoint and falls back to the letter avatar.
const iconCache = () => { try { return JSON.parse(localStorage.getItem("icons") || "{}"); } catch { return {}; } };
function cacheIcons(players) { try { localStorage.setItem("icons", JSON.stringify(Object.fromEntries(players.filter(p => p.icon).map(p => [p.id, p.icon])))); } catch {} }
function pickAv(p) {
  const ic = iconCache()[p.id];
  if (ic) return avatar({ id: p.id, nick: p.name, icon: ic }, 64);
  return `<span class="pav">${avatar({ id: p.id, nick: p.name }, 64)}<img class="av pimg" style="width:64px;height:64px" src="/api/icon/${p.id}" alt="" onerror="this.remove()"></span>`;
}
async function showPicker() {
  $("#app").hidden = true; $("#picker").hidden = false;
  const { appName, players } = await (await fetch("/api/players")).json();
  document.title = appName;
  $("#pickList").innerHTML = players.map(p => `<button class="pick" data-id="${p.id}">${pickAv(p)}<span>${esc(p.name)}</span></button>`).join("");
  $("#pickList").onclick = e => { const b = e.target.closest(".pick"); if (b) { S.me = b.dataset.id; localStorage.setItem("me", S.me); start(); } };
}

/* ---------- start / poll ---------- */
async function start() {
  const { appName } = await (await fetch("/api/players")).json();
  $("#picker").hidden = true; $("#app").hidden = false;
  $("#appName").textContent = appName;
  S.last = {}; S.fxGid = null; S.gameHidden = false; S.playGid = null;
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
  // S.playGid = which of your running games the table shows (you can be in several at once)
  const d = await api("poll?id=" + S.me + (S.playGid ? "&gid=" + S.playGid : ""));
  if (!d.players || n < S.applied) return;
  S.applied = n; S.polledAt = Date.now(); S.data = d; cacheIcons(d.players);
  S.playGid = d.play ? d.play.gid : null;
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
    $("#memberCount").textContent = d.players.length + " leden";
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
  if (pl && S.fxGid !== pl.gid) { S.fxGid = pl.gid; resetTable(); S.fxSeq = pl.fx?.seq || 0; S.drawSeq = pl.draws?.seq || 0; S.lastSeq = pl.last?.seq || 0; S.gameHidden = false; S.sel = null; S.cInit = false; }
  if (pl?.status === "done") S.gameHidden = false;
  if (!pl) { S.fxGid = null; S.pick = null; }
  const { now, ...pk } = pl || {};
  once("play", [pk, S.gameHidden, S.pick, S.endStage, S.sel], renderGame);
  chatFx();
}

// Game-log background: a scatter of Ocho cards (Assets/Games/Ocho/{Blue,Green,Yellow,Red}/{x}.png), the same for a given game every time.
// kind "imposter": the same scatter, but with "?" cards (pure CSS, see game-log.css).
function rbgHtml(id, kind) {
  let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const r = () => (h = (h * 1664525 + 1013904223) >>> 0) / 4294967296;
  const cols = ["Blue", "Green", "Yellow", "Red"], vals = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "Skip", "Reverse", "Draw Two"];
  let o = "";
  for (let i = 0; i < 14; i++) {
    const row = i % 2, x = (i >> 1) / 6 * 100 + (r() - .5) * 5, y = row ? 50 + r() * 12 : -22 + r() * 12, rot = (r() - .5) * 56;
    o += kind === "imposter"
      ? `<i class="q q${i % 3}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--r:${rot.toFixed(0)}deg">?</i>`
      : `<img src="/games/Ocho/${cols[(i + (r() * 4 | 0)) % 4]}/${encodeURIComponent(vals[r() * vals.length | 0])}.png" alt="" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--r:${rot.toFixed(0)}deg" onerror="cardErr(this)">`;
  }
  return o;
}
function renderChat() {
  const el = $("#chatList"), d = S.data;
  const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80 || !el.children.length;
  el.innerHTML = d.chat.map(c => {
    if (c.type === "result") {
      const W = c.winners || [c.winner];
      return `<div class="result${c.kind === "imposter" ? " imp" : ""}"><div class="rbg">${rbgHtml(c.id, c.kind)}</div><div class="top"><h3>${W.map(id => esc(nick(id))).join(" &amp; ")} wint</h3><div class="row">${c.players.map(id => { const p = player(id); return `<div class="p ${W.includes(id) ? "w" : ""}">${avatar(p, 64, W.includes(id) ? "ring" : "")}<span>${(c.kind === "imposter" ? p?.iwins : c.kind === "pesten" ? p?.pwins : p?.wins) ?? 0}<br>WINS</span></div>`; }).join("")}</div><div class="game">${esc(c.game)}</div></div><button class="review" data-review="${c.id}">BEKIJKEN</button></div>`;
    }
    const p = player(c.from);
    if (c.system) return `<div class="sys">${esc(p?.nick)} ${esc(c.text)}</div>`;
    const mine = c.from === S.me;
    const body = c.type === "sticker" ? `<img class="stk" src="${S.stickerBase}${encodeURIComponent(c.sticker)}" alt="" onerror="stkErr(this)">` : `<div class="bubble">${esc(c.text)}</div>`;
    return `<div class="msg ${mine ? "me" : ""}">${avatar(p, 34)}<div class="col"><div class="who"><b>${mine ? "Jij" : esc(p?.nick)}</b><time>${fmtTime(c.ts)}</time></div>${body}</div></div>`;
  }).join("");
  if (nearBottom) { el.scrollTop = el.scrollHeight; el.querySelectorAll("img").forEach(i => i.addEventListener("load", () => el.scrollTop = el.scrollHeight)); }
}

function renderGames() {
  const d = S.data;
  const list = d.games.filter(g => !g.done);
  $("#gamesEmpty").hidden = list.length > 0;
  $("#gamesList").innerHTML = list.map(g => {
    // the X (cancel) is always available: the host any time, and any player once the game has started
    const inGame = g.players.includes(S.me), canX = inGame && (g.host === S.me || g.started);
    const slots = Array.from({ length: g.open ? g.players.length : g.slots }, (_, i) => { const p = player(g.players[i]); return `<div class="slot">${avatar(p, 52)}<span>${p ? esc(p.nick) : ""}</span></div>`; }).join("");
    const label = g.type === "bimbam" ? `${g.players.length} speler${g.players.length === 1 ? "" : "s"} \u00b7 ${g.opts?.secs || 60}s` : g.open ? `${g.players.length} speler${g.players.length === 1 ? "" : "s"} \u00b7 ${g.opts?.imposters || 1} imposter${(g.opts?.imposters || 1) > 1 ? "s" : ""}` : g.invited ? `1v1 vs ${esc(nick(g.invited))}` : `${g.players.length}/${g.slots}`;
    const btn = g.started
      ? (inGame ? `<button class="btn" data-resume="${g.gid}">${g.done ? "Bekijk uitslag" : "Verder spelen"}</button>` : `<div class="inprog">Bezig</div>`)
      : (inGame ? (g.open && g.host === S.me ? `${g.type === "bimbam" ? `<button class="btn ghost" data-order="${g.gid}">Volgorde kiezen</button>` : ""}<button class="btn" data-start="${g.gid}">Spelen</button>` : `<button class="btn ghost" data-leave="${g.gid}">Verlaten</button>`) : `<button class="btn" data-join="${g.gid}">Meedoen</button>`);
    return `<div class="game-card">${canX ? `<button class="x" data-cancel="${g.gid}" data-started="${g.started ? 1 : ""}" aria-label="Spel verwijderen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ""}<div class="gh ${canX ? "hx" : ""}"><span class="gn">${esc(g.name)}</span><span class="gs">${label}</span></div><div class="slots">${slots}</div>${btn}</div>`;
  }).join("");
}

function renderOnline() {
  const d = S.data, list = d.players.filter(p => d.online.includes(p.id));
  const row = p => `<button class="prow" data-p="${p.id}">${avatar(p, 50)}<div class="nm">${esc(p.nick)}${p.id === S.me ? ' <span class="real">(you)</span>' : ""}</div>${p.id !== S.me && unread(p.id) ? '<span class="dot"></span>' : ""}</button>`;
  $("#onlineList").innerHTML = list.length ? list.map(row).join("") : `<div class="none-online">Niemand online</div>`;
}

function renderDms() {
  const d = S.data;
  const th = Object.entries(d.dms).map(([k, l]) => ({ id: k.split("|").find(x => x !== S.me), last: l[l.length - 1] }))
    .filter(t => t.id && t.last && player(t.id)).sort((a, b) => b.last.ts - a.last.ts);
  $("#dmsEmpty").hidden = th.length > 0;
  $("#dmsList").innerHTML = th.map(t => {
    const p = player(t.id), l = t.last;
    const prev = l.system ? `${l.from === S.me ? "Jij" : p.nick} ${l.text}` : (l.from === S.me ? "Jij: " : "") + l.text;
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
    ? list.map(f => `<div class="stk${fav.has(f) ? " fav" : ""}" data-s="${esc(f)}"><img src="${S.stickerBase}${encodeURIComponent(f)}" alt="" onerror="stkErr(this)"><span class="heart" data-fav="${esc(f)}" role="button" aria-label="Favoriet">${HEART}</span></div>`).join("")
    : `<div class="none">Nog geen stickers. Voeg PNG’s toe aan Assets/General/Stickers.</div>`;
  $("#stickerMenu").innerHTML = html;
  if ($("#gcMenu")) $("#gcMenu").innerHTML = html;
}
// heart toggles a favourite (menu stays open); tapping the sticker sends it. inGame = sent from the in-game chat (goes to that game only, not the lobby chat)
const stickerClick = (after, inGame) => async e => {
  const h = e.target.closest("[data-fav]");
  if (h) { toggleFav(h.dataset.fav); return renderStickers(); }
  const b = e.target.closest("[data-s]"); if (!b) return;
  $("#stickerMenu").hidden = true; after && after();
  await api("chat", { sticker: b.dataset.s, ...(inGame ? { gid: S.data?.play?.gid } : {}) }); poll();
};
$("#stickerMenu").onclick = stickerClick();
$("#chatList").onclick = e => {
  const b = e.target.closest("[data-review]"); if (!b) return;
  const c = S.data.chat.find(x => x.id === b.dataset.review); if (!c) return;
  const W = c.winners || [c.winner], ids = [...W, ...c.players.filter(id => !W.includes(id))];
  const info = c.imp ? `<div class="revinfo">Het woord was <b>${esc(c.imp.secret)}</b><br>Imposter${c.imp.imps.length > 1 ? "s" : ""}: <b>${c.imp.imps.map(id => esc(nick(id))).join(", ")}</b></div>` : "";
  openSheet(`<div class="endwrap">${sceneInner(ids, W, c.left)}${info}<small>Tik om te sluiten</small></div>`, "center");
  $("#sheet").onclick = closeSheet;
};

/* ---------- games tab ---------- */
$("#gamesList").onclick = async e => {
  const j = e.target.closest("[data-join]"), l = e.target.closest("[data-leave]"), c = e.target.closest("[data-cancel]"), r = e.target.closest("[data-resume]"), st = e.target.closest("[data-start]"), od = e.target.closest("[data-order]");
  if (r) { S.playGid = r.dataset.resume; S.gameHidden = false; S.last.play = null; await poll(); return; }
  if (od) return openBbbOrder(od.dataset.order);
  if (st) { await api("game/start", { gid: st.dataset.start }); poll(); return; }
  if (c && c.dataset.started && !confirm("Dit spel voor iedereen stoppen?")) return;
  if (j) await api("game/join", { gid: j.dataset.join });
  if (l) await api("game/leave", { gid: l.dataset.leave });
  if (c) await api("game/cancel", { gid: c.dataset.cancel });
  if (j || l || c) poll();
};
// openNewGame() lives in create.js
$("#createGameBtn").onclick = () => openNewGame();
$("#newGameBtn").onclick = () => openNewGame();

function openSheet(html, mode) {
  const o = $("#sheet");
  o.className = "overlay" + (mode === true ? " full" : mode === "center" ? " center" : "");
  o.innerHTML = html; o.hidden = false;
  o.onclick = e => { if (e.target === o && mode !== true) closeSheet(); };
}
const closeSheet = () => { $("#sheet").hidden = true; $("#sheet").innerHTML = ""; S.dm = null; };

/* card art: tries every likely folder/case combination, then gives up and shows the plain CSS card. (Used by cards, game covers and the result backdrop.) */
window.cardErr = img => {
  if (!img.dataset.r) img.dataset.r = img.getAttribute("src").replace(/^\/games\//, "");
  const r = img.dataset.r, k = +(img.dataset.k || 0);
  const lowFirst = r.replace(/^[^/]+/, m => m.toLowerCase());
  const tries = [];
  for (const pre of ["/Assets/Games/", "/Assets/games/", "/games/"]) for (const v of [r, lowFirst, r.toLowerCase()]) tries.push(pre + v);
  const next = tries.filter(t => t !== img.getAttribute("src"))[k];
  if (!next) return img.remove();
  img.dataset.k = k + 1; img.src = next;
};

/* ---------- online + dms -> player popup / thread ---------- */
$("#onlineList").onclick = e => { const b = e.target.closest("[data-p]"); if (b) openPlayer(b.dataset.p); };
$("#dmsList").onclick = e => { const b = e.target.closest("[data-p]"); if (b) openDM(b.dataset.p); };
function openPlayer(id) {
  const p = player(id), self = id === S.me;
  openSheet(`<div class="panel">${avatar(p, 110)}<div class="nm">${esc(p.nick)}</div><div class="real">${esc(p.name)}</div><div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center"><div class="stat"><b>${p.wins}</b><span>OCHO ZEGES</span></div><div class="stat"><b>${p.iwins || 0}</b><span>IMPOSTER ZEGES</span></div><div class="stat"><b>${p.pwins || 0}</b><span>PESTEN ZEGES</span></div></div>${self ? "" : `<button class="btn" id="msgBtn">Bericht</button>`}</div>`);
  $("#sheet").onclick = e => { if (e.target === $("#sheet")) closeSheet(); };
  const c = $("#msgBtn"); if (c) c.onclick = () => openDM(id);
}
function openDM(id) {
  const p = player(id);
  openSheet(`<div class="profile dm"><div class="bar"><button class="round" id="dBack" aria-label="Terug">&#8249;</button>${avatar(p, 36)}<span>${esc(p.nick)}</span></div>
    <div id="dmList"></div>
    <div class="composer"><button class="ico" id="dGame" aria-label="Uitdagen voor 1 tegen 1"><svg viewBox="0 0 24 24"><path d="M6 8h12a4 4 0 0 1 3.9 4.9l-.8 3.6a2.5 2.5 0 0 1-4.2 1.2L15 16H9l-1.9 1.7a2.5 2.5 0 0 1-4.2-1.2l-.8-3.6A4 4 0 0 1 6 8Z"/><path d="M8 10.5v3M6.5 12h3"/><circle cx="15.5" cy="11.5" r=".6"/><circle cx="17.5" cy="13" r=".6"/></svg></button>
    <input id="dInput" type="text" placeholder="Zeg hallo..." maxlength="500" autocomplete="off" enterkeyhint="send">
    <button class="ico send" id="dSend" aria-label="Versturen"><svg viewBox="0 0 24 24"><path d="M3 11.5 21 3l-8.5 18-2.2-7.3L3 11.5Z"/></svg></button></div></div>`, true);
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
  }).join("") : `<div class="sys">Nog geen berichten. Daag via het spelicoon ${esc(nick(id))} uit voor een duel.</div>`;
  if (near) el.scrollTop = el.scrollHeight;
  markSeen(k);
}
// "Seen" = the newest incoming message's own (server) timestamp, not the phone's clock, so clock drift can't leave a DM unread.
function markSeen(k) {
  const t = lastIn(k); if (!t || t <= +(localStorage.getItem(seenKey(k)) || 0)) return;
  localStorage.setItem(seenKey(k), t);
  renderDms(); renderOnline(); setBadge("dms", S.data.players.filter(p => p.id !== S.me && unread(p.id)).length);
}

/* ---------- own profile ---------- */
$("#profileBtn").onclick = openProfile;
function openProfile() {
  const me = player(S.me);
  openSheet(`<div class="profile"><div class="bar"><button class="round" id="pBack" aria-label="Terug">&#8249;</button>Profiel</div>
    <div class="pbody"><div class="avwrap" id="avWrap">${avatar(me, 140)}<button class="cam" id="camBtn" aria-label="Foto wijzigen"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-2h6l2 2h3v11H4V8Z"/><circle cx="12" cy="13" r="3.5"/></svg></button></div>
    <div class="nickrow"><input id="nickInput" value="${esc(me.nick)}" maxlength="20" aria-label="Bijnaam"><button class="btn" id="saveNick">Opslaan</button></div>
    <div class="real">${esc(me.name)}</div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center"><div class="stat"><b>${me.wins}</b><span>OCHO ZEGES</span></div><div class="stat"><b>${me.iwins || 0}</b><span>IMPOSTER ZEGES</span></div><div class="stat"><b>${me.pwins || 0}</b><span>PESTEN ZEGES</span></div></div>
    <button class="link" id="switchBtn">Iemand anders? Wissel van speler</button></div></div>`, true);
  $("#pBack").onclick = closeSheet;
  $("#camBtn").onclick = () => $("#fileInput").click();
  $("#saveNick").onclick = async () => { await api("profile", { nick: $("#nickInput").value }); await poll(); toast("Opgeslagen"); };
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