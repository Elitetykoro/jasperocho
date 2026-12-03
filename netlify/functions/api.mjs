import { getStore } from "@netlify/blobs";
import cfg from "../../players.json";
import * as E from "../../ocho-engine.mjs";
import * as I from "../../imposter-engine.mjs";

const PLAYERS = cfg.players;
const GAME_TYPES = [
  { id: "ocho", name: "Ocho", desc: "Match colors and numbers. Empty your hand to win." },
  { id: "imposter", name: "Guess the Imposter", desc: "Find the imposter by the words they say. 3+ players." },
];
const ONLINE_MS = 20000;
const WEEK = 7 * 24 * 3600 * 1000; // chat and DMs older than this are removed
const MAX_GAMES = 5; // games one player can be in at the same time

const store = () => getStore({ name: "club", consistency: "strong" });
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const uid = () => Math.random().toString(36).slice(2, 10);
const known = id => PLAYERS.some(p => p.id === id);
const emptyState = () => ({ profiles: {}, wins: {}, iwins: {}, chat: [], gchat: [], games: [], dms: {} });
const dmKey = (a, b) => [a, b].sort().join("|");
const activeCount = (state, id) => state.games.filter(g => !g.done && g.players.includes(id)).length;

function prune(state) {
  const cut = Date.now() - WEEK;
  state.chat = state.chat.filter(c => c.ts > cut);
  state.games = state.games.filter(g => !g.done || Date.now() - (g.doneAt || 0) < 600000); // finished games vanish after 10 min
  state.gchat = (state.gchat || []).filter(c => state.games.some(g => g.gid === c.gid)); // in-game chat lives and dies with its game
  for (const k of Object.keys(state.dms || {})) state.dms[k] = state.dms[k].filter(m => m.ts > cut);
}
function view(state) {
  return PLAYERS.map(p => {
    const pr = state.profiles[p.id] || {};
    return { id: p.id, name: p.name, nick: pr.nick || p.nick || p.name, icon: pr.icon || null, wins: state.wins[p.id] || 0, iwins: (state.iwins || {})[p.id] || 0 };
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
  // game.opts = { mode, blitz, team, custom } (older lobbies only have .chaotic); imposter: { imposters, anon }
  const eng = game.type === "imposter" ? I : E;
  await s.setJSON("game-" + game.gid, eng.createGame(game.players, game.opts || { mode: game.chaotic ? "chaotic" : "normal" }, Date.now()));
  game.started = true;
}
// Counts the win and posts the result in the chat once, when a game is done. Mutates `state` (the caller saves it).
async function finalize(s, state, gid) {
  const fin = await mutateGame(s, gid, g => (g.status === "done" && !g.finalized ? ((g.finalized = true), null) : "skip"));
  if (!fin.ok) return;
  const lobby = state.games.find(x => x.gid === gid);
  const winners = fin.g.winners || [fin.g.winner]; // teams / imposter: several winners
  const isImp = fin.g.type === "imposter", bucket = isImp ? (state.iwins ||= {}) : state.wins; // imposter wins are counted separately
  for (const w of winners) bucket[w] = (bucket[w] || 0) + 1;
  say(state, "result", { game: lobby?.name || "Ocho", winner: fin.g.winner, winners, players: fin.g.order, left: fin.g.hands ? Object.fromEntries(fin.g.order.map(id => [id, fin.g.hands[id].length])) : undefined, kind: isImp ? "imposter" : "ocho", imp: isImp ? { secret: fin.g.secret, imps: fin.g.imps } : undefined });
  if (lobby) { lobby.done = true; lobby.doneAt = Date.now(); }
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
    const id = url.searchParams.get("id"), gid = url.searchParams.get("gid");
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

    // the running game this player is looking at (you can be in several): the one asked for, else the first unfinished one
    let play = null;
    const mineAll = state.games.filter(g => g.started && g.players.includes(id));
    const mine = mineAll.find(g => g.gid === gid) || mineAll.find(g => !g.done) || mineAll[0];
    if (mine) {
      let g = await s.get("game-" + mine.gid, { type: "json" });
      if (mine.type === "imposter") {
        // a phase that ran out of time moves on; a game that just ended is counted here (nobody has to act for that)
        if (g && g.status !== "done" && now > g.deadline) {
          const o = await mutateGame(s, mine.gid, gg => { I.tick(gg, Date.now()); return null; });
          if (o.g) g = o.g;
        }
        if (g && g.status === "done" && !g.finalized) {
          const st = (await s.get("state", { type: "json" })) || emptyState();
          await finalize(s, st, mine.gid);
          await s.setJSON("state", st);
          g = await s.get("game-" + mine.gid, { type: "json" }) || g;
        }
        if (g) play = { gid: mine.gid, ...I.viewFor(g, id, Date.now()) };
      } else {
        // turn timeout, or a delayed Blue Ghost penalty that is due
        const due = g && g.status === "play" && (now > g.deadline || (g.fx?.pendingDraw && now >= g.fx.applyAt));
        if (due) {
          const o = await mutateGame(s, mine.gid, gg => { E.tick(gg, Date.now()); return null; });
          if (o.g) g = o.g;
        }
        if (g) play = { gid: mine.gid, ...E.viewFor(g, id, Date.now()) };
      }
    }
    return json({ players: view(state), online, chat: state.chat.filter(c => Date.now() - c.ts < WEEK).slice(-150), gchat: play ? (state.gchat || []).filter(c => c.gid === play.gid).slice(-30) : [], games, dms, play, gameTypes: GAME_TYPES });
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
    if (body.gid) {
      // in-game chat: only seen by the players of that game, never shown in the lobby chat
      const gm = state.games.find(g => g.gid === body.gid && g.started && g.players.includes(me));
      if (!gm) return json({ error: "You're not in this game." }, 400);
      (state.gchat ||= []).push({ id: uid(), ts: Date.now(), gid: gm.gid, type: sticker ? "sticker" : "msg", from: me, text, sticker });
      state.gchat = state.gchat.slice(-150);
    } else say(state, sticker ? "sticker" : "msg", { from: me, text, sticker });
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
    if (activeCount(state, me) >= MAX_GAMES) return json({ error: "You can be in 5 games at most." }, 400);
    if (type.id === "imposter") {
      // no player limit: the host presses Play (game/start). slots is only a large placeholder.
      const imps = Math.min(3, Math.max(1, parseInt(body.imposters) || 1));
      state.games.push({ gid: uid(), type: "imposter", name: "Guess the Imposter", opts: { imposters: imps, anon: body.anon !== false }, host: me, slots: 99, open: true, players: [me], invited: null, createdAt: Date.now() });
    } else {
    const target = body.target && known(body.target) && body.target !== me ? body.target : null;
    const mode = ["normal", "chaotic", "custom"].includes(body.mode) ? body.mode : "normal", tk = !target && (body.team === true ? "2v2" : E.TEAM_MODES[body.team] ? body.team : null);
    const size = target ? 2 : tk ? E.teamSize(tk) : Math.min(8, Math.max(2, parseInt(body.size) || 2));
    let custom = null;
    if (mode === "custom") { const r = E.sanitizeCustom(body.custom, size); if (r.error) return json({ error: r.error }, 400); custom = r.custom; }
    const name = "Ocho" + (mode === "chaotic" ? " Chaotic" : mode === "custom" ? " Custom" : "") + (tk ? " " + tk : "") + (body.blitz ? " Blitz" : "");
    state.games.push({ gid: uid(), type: type.id, name, opts: { mode, blitz: !!body.blitz, team: tk || false, custom }, host: me, slots: size, players: [me], invited: target, createdAt: Date.now() });
    if (target) sayDm(state, me, target, { from: me, text: `challenged you to a 1v1 of ${type.name}. Join from the Games tab.`, system: true });
    }
  }

  else if (route === "game/join") {
    const game = state.games.find(g => g.gid === body.gid);
    if (!game || game.started) return json({ error: "Game is gone." }, 400);
    if (game.players.includes(me)) return json({ error: "You're already in this game." }, 400);
    if (activeCount(state, me) >= MAX_GAMES) return json({ error: "You can be in 5 games at most." }, 400);
    if (game.invited && game.invited !== me) return json({ error: "This 1v1 is for someone else." }, 400);
    if (game.players.length >= game.slots) return json({ error: "Game is full." }, 400);
    game.players.push(me);
    if (game.players.length === game.slots) await startGame(s, game);
  }

  else if (route === "game/start") {
    // imposter games: the host presses Play once enough players have joined
    const game = state.games.find(g => g.gid === body.gid);
    if (!game || game.started || game.type !== "imposter" || game.host !== me) return json({ error: "Can't start this game." }, 400);
    const er = I.startError(game.players.length, game.opts.imposters);
    if (er) return json({ error: er }, 400);
    await startGame(s, game);
  }

  else if (route === "game/leave") {
    const game = state.games.find(g => g.gid === body.gid && !g.started && g.players.includes(me));
    if (game) {
      game.players = game.players.filter(p => p !== me);
      if (!game.players.length) state.games = state.games.filter(g => g !== game);
      else if (game.host === me) game.host = game.players[0];
    }
  }

  else if (route === "game/cancel") {
    // host can cancel any time; any player can cancel once the game has started
    const game = state.games.find(g => g.gid === body.gid);
    if (game && (game.host === me || (game.started && game.players.includes(me)))) {
      state.games = state.games.filter(g => g !== game);
      await s.delete("game-" + game.gid).catch(() => {});
    }
  }

  else if (route === "ocho/act") {
    const out = await mutateGame(s, body.gid, g => (g.order.includes(me) ? E.act(g, me, body, Date.now()) : "You're not in this game."));
    if (out.error) return json(out, 400);
    actPlay = { gid: body.gid, ...E.viewFor(out.g, me, Date.now()) };
    if (out.g.status === "done") await finalize(s, state, body.gid);
  }

  else if (route === "imp/act") {
    const out = await mutateGame(s, body.gid, g => (g.order.includes(me) ? (I.tick(g, Date.now()), I.act(g, me, body, Date.now())) : "You're not in this game."));
    if (out.error) return json(out, 400);
    actPlay = { gid: body.gid, ...I.viewFor(out.g, me, Date.now()) };
    if (out.g.status === "done") await finalize(s, state, body.gid);
  }

  else if (route === "ocho/close" || route === "imp/close") {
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