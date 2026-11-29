import { getStore } from "@netlify/blobs";
import cfg from "../../players.json";
import * as E from "../../ocho-engine.mjs";

const PLAYERS = cfg.players;
const GAME_TYPES = [
  { id: "ocho", name: "Ocho", desc: "Match colors and numbers. Empty your hand to win." },
];
const ONLINE_MS = 20000;
const WEEK = 7 * 24 * 3600 * 1000; // chat and DMs older than this are removed

const store = () => getStore({ name: "club", consistency: "strong" });
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const uid = () => Math.random().toString(36).slice(2, 10);
const known = id => PLAYERS.some(p => p.id === id);
const emptyState = () => ({ profiles: {}, wins: {}, chat: [], games: [], dms: {} });
const dmKey = (a, b) => [a, b].sort().join("|");
const inGame = (state, id) => state.games.some(g => !g.done && g.players.includes(id));

function prune(state) {
  const cut = Date.now() - WEEK;
  state.chat = state.chat.filter(c => c.ts > cut);
  state.games = state.games.filter(g => !g.done || Date.now() - (g.doneAt || 0) < 600000); // finished games vanish after 10 min
  for (const k of Object.keys(state.dms || {})) state.dms[k] = state.dms[k].filter(m => m.ts > cut);
}
function view(state) {
  return PLAYERS.map(p => {
    const pr = state.profiles[p.id] || {};
    return { id: p.id, name: p.name, nick: pr.nick || p.nick || p.name, icon: pr.icon || null, wins: state.wins[p.id] || 0 };
  });
}
function say(state, type, extra) {
  state.chat.push({ id: uid(), ts: Date.now(), type, ...extra });
  if (state.chat.length > 200) state.chat = state.chat.slice(-200);
}
function sayDm(state, a, b, extra) {
  state.dms ||= {};
  const k = dmKey(a, b), list = state.dms[k] || (state.dms[k] = []);
  list.push({ id: uid(), ts: Date.now(), ...extra });
  if (list.length > 200) state.dms[k] = list.slice(-200);
}

// Optimistic-concurrency update of one running game. fn mutates g and returns an error string or null.
async function mutateGame(s, gid, fn) {
  for (let i = 0; i < 6; i++) {
    const r = await s.getWithMetadata("game-" + gid, { type: "json" });
    if (!r || !r.data) return { error: "Game not found." };
    const g = r.data, err = fn(g);
    if (err) return { error: err };
    const w = await s.setJSON("game-" + gid, g, { onlyIfMatch: r.etag });
    if (w?.modified !== false) return { ok: true, g };
  }
  return { error: "Busy, try again." };
}
async function startGame(s, game) {
  await s.setJSON("game-" + game.gid, E.createGame(game.players, game.chaotic, Date.now()));
  game.started = true;
}

export default async (req) => {
  const s = store();
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\//, "");

  if (route === "players") return json({ appName: cfg.appName, players: PLAYERS.map(p => ({ id: p.id, name: p.name })) });

  if (route.startsWith("icon/")) {
    const data = await s.get("icon-" + route.slice(5));
    if (!data) return new Response("", { status: 404 });
    const [head, b64] = data.split(",");
    const mime = head.match(/data:(.*?);/)?.[1] || "image/jpeg";
    return new Response(Buffer.from(b64, "base64"), { headers: { "content-type": mime, "cache-control": "public, max-age=31536000, immutable" } });
  }

  if (route === "poll") {
    const id = url.searchParams.get("id");
    const [state, presence] = await Promise.all([
      s.get("state", { type: "json" }).then(v => v || emptyState()),
      s.get("presence", { type: "json" }).then(v => v || {}),
    ]);
    const now = Date.now();
    if (known(id) && now - (presence[id] || 0) > 5000) {
      presence[id] = now;
      await s.setJSON("presence", presence);
    }
    const online = PLAYERS.map(p => p.id).filter(pid => now - (presence[pid] || 0) < ONLINE_MS);
    const dms = {};
    for (const [k, list] of Object.entries(state.dms || {})) if (k.split("|").includes(id)) dms[k] = list.filter(m => Date.now() - m.ts < WEEK).slice(-100);
    const games = state.games.filter(g => !g.invited || g.players.includes(id) || g.invited === id);

    let play = null;
    const mine = state.games.find(g => g.started && g.players.includes(id));
    if (mine) {
      let g = await s.get("game-" + mine.gid, { type: "json" });
      if (g && g.status === "play" && now > g.deadline) {
        const o = await mutateGame(s, mine.gid, gg => { E.tick(gg, Date.now()); return null; });
        if (o.g) g = o.g;
      }
      if (g) play = { gid: mine.gid, ...E.viewFor(g, id, Date.now()) };
    }
    return json({ players: view(state), online, chat: state.chat.filter(c => Date.now() - c.ts < WEEK).slice(-150), games, dms, play, gameTypes: GAME_TYPES });
  }

  if (req.method !== "POST") return json({ error: "not found" }, 404);
  const body = await req.json().catch(() => ({}));
  const me = body.id;
  if (!known(me)) return json({ error: "unknown player" }, 400);
  const state = (await s.get("state", { type: "json" })) || emptyState();
  let actPlay = null;
  prune(state);

  if (route === "chat") {
    const text = String(body.text || "").trim().slice(0, 500);
    const sticker = body.sticker ? String(body.sticker) : "";
    if (sticker && /[\/\\]/.test(sticker)) return json({ error: "bad sticker" }, 400);
    if (!text && !sticker) return json({ error: "empty" }, 400);
    say(state, sticker ? "sticker" : "msg", { from: me, text, sticker });
  }

  else if (route === "dm") {
    const to = body.to;
    if (!known(to) || to === me) return json({ error: "bad recipient" }, 400);
    const text = String(body.text || "").trim().slice(0, 500);
    if (!text) return json({ error: "empty" }, 400);
    sayDm(state, me, to, { from: me, text });
  }

  else if (route === "profile") {
    const pr = state.profiles[me] || (state.profiles[me] = {});
    if (typeof body.nick === "string") {
      const n = body.nick.trim().slice(0, 20);
      if (n) pr.nick = n;
    }
    if (body.icon) {
      if (!/^data:image\/(jpeg|png|webp);base64,/.test(body.icon) || body.icon.length > 500000) return json({ error: "bad image" }, 400);
      await s.set("icon-" + me, body.icon);
      pr.icon = Date.now();
    }
  }

  else if (route === "game/create") {
    const type = GAME_TYPES.find(t => t.id === body.type) || GAME_TYPES[0];
    if (inGame(state, me)) return json({ error: "Finish or leave your current game first." }, 400);
    const target = body.target && known(body.target) && body.target !== me ? body.target : null;
    const size = target ? 2 : Math.min(8, Math.max(2, parseInt(body.size) || 2));
    state.games.push({ gid: uid(), type: type.id, name: body.mode === "chaotic" ? "Ocho Chaotic" : type.name, chaotic: body.mode === "chaotic", host: me, slots: size, players: [me], invited: target });
    if (target) sayDm(state, me, target, { from: me, text: `challenged you to a 1v1 of ${type.name}. Join from the Games tab.`, system: true });
  }

  else if (route === "game/join") {
    const game = state.games.find(g => g.gid === body.gid);
    if (!game || game.started) return json({ error: "Game is gone." }, 400);
    if (inGame(state, me)) return json({ error: "Finish or leave your current game first." }, 400);
    if (game.invited && game.invited !== me) return json({ error: "This 1v1 is for someone else." }, 400);
    if (game.players.length >= game.slots) return json({ error: "Game is full." }, 400);
    game.players.push(me);
    if (game.players.length === game.slots) await startGame(s, game);
  }

  else if (route === "game/leave") {
    const game = state.games.find(g => !g.started && g.players.includes(me));
    if (game) {
      game.players = game.players.filter(p => p !== me);
      if (!game.players.length) state.games = state.games.filter(g => g !== game);
      else if (game.host === me) game.host = game.players[0];
    }
  }

  else if (route === "game/cancel") {
    state.games = state.games.filter(g => !(g.gid === body.gid && g.host === me && !g.started));
  }

  else if (route === "ocho/act") {
    const out = await mutateGame(s, body.gid, g => (g.order.includes(me) ? E.act(g, me, body, Date.now()) : "You're not in this game."));
    if (out.error) return json(out, 400);
    actPlay = { gid: body.gid, ...E.viewFor(out.g, me, Date.now()) };
    if (out.g.status === "done") {
      const fin = await mutateGame(s, body.gid, g => (g.status === "done" && !g.finalized ? ((g.finalized = true), null) : "skip"));
      if (fin.ok) {
        const lobby = state.games.find(x => x.gid === body.gid);
        const w = fin.g.winner;
        state.wins[w] = (state.wins[w] || 0) + 1;
        say(state, "result", { game: lobby?.name || "Ocho", winner: w, players: fin.g.order, left: Object.fromEntries(fin.g.order.map(id => [id, fin.g.hands[id].length])) });
        if (lobby) { lobby.done = true; lobby.doneAt = Date.now(); }
      }
    }
  }

  else if (route === "ocho/close") {
    const game = state.games.find(g => g.gid === body.gid && g.done && g.players.includes(me));
    if (game) {
      game.players = game.players.filter(p => p !== me);
      if (!game.players.length) state.games = state.games.filter(g => g !== game);
    }
  }

  else return json({ error: "not found" }, 404);

  await s.setJSON("state", state);
  return json(actPlay ? { ok: true, play: actPlay } : { ok: true });
};

export const config = { path: "/api/*" };