
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const S = { stickerBase: "/stickers/", me: localStorage.getItem("me"), data: null, tab: "chat", stickers: [], last: {}, dm: null, pick: null, gameHidden: false, fxGid: null, fxSeq: 0, polledAt: 0, expPoll: 0, pseq: 0, applied: 0 };
const dmKey = (a, b) => [a, b].sort().join("|");
const seenKey = k => "dmseen:" + S.me + ":" + k;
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
  } catch { toast("Verbindingsprobleem"); return {}; }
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

