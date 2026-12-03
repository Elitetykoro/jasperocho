// Preview-only fake backend. Used automatically when /api isn't available (e.g. VS Code Go Live).
// Data lives in this browser's localStorage. Everyone counts as online. Never kicks in on Netlify.
// Other players are bots: they join your open games right away and play their turns automatically.
(() => {
  const real = window.fetch.bind(window);
  const base = new URL("../", document.currentScript.src).href; // project root (players.json + ocho-engine.mjs live there)
  const KEY = "mock-state";
  const MAX_GAMES = 5; // games one player can be in at the same time
  const TYPES = [
    { id: "ocho", name: "Ocho", desc: "Match colors and numbers. Empty your hand to win." },
    { id: "imposter", name: "Guess the Imposter", desc: "Find the imposter by the words they say. 3+ players." },
  ];
  const uid = () => Math.random().toString(36).slice(2, 10);
  const dmKey = (a, b) => [a, b].sort().join("|");
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{"profiles":{},"wins":{},"iwins":{},"chat":[],"gchat":[],"games":[],"dms":{},"eng":{}}');
  let cfg, E, I;
  const getCfg = async () => cfg || (cfg = await (await real(base + "players.json")).json());
  const getE = async () => E || (E = await import(base + "ocho-engine.mjs"));
  const getI = async () => I || (I = await import(base + "imposter-engine.mjs"));
  const json = d => new Response(JSON.stringify(d), { headers: { "content-type": "application/json" } });

  async function handle(route, body, params) {
    const c = await getCfg(), e = await getE(), im = await getI(), s = load(), now = Date.now();
    s.eng ||= {}; s.dms ||= {}; s.chat ||= []; s.gchat ||= []; s.games ||= []; s.wins ||= {}; s.iwins ||= {}; s.profiles ||= {};
    const WEEK = 6048e5; // chat and DMs older than a week are removed
    s.chat = s.chat.filter(m => now - m.ts < WEEK);
    for (const k of Object.keys(s.dms)) s.dms[k] = s.dms[k].filter(m => now - m.ts < WEEK);
    s.gchat = s.gchat.filter(m => s.games.some(g => g.gid === m.gid)); // in-game chat lives and dies with its game
    const known = id => c.players.some(p => p.id === id);
    const view = () => c.players.map(p => { const pr = s.profiles[p.id] || {}; return { id: p.id, name: p.name, nick: pr.nick || p.nick || p.name, icon: pr.icon || null, wins: s.wins[p.id] || 0, iwins: s.iwins[p.id] || 0 }; });
    const say = (type, extra) => s.chat.push({ id: uid(), ts: now, type, ...extra });
    const sayDm = (a, b, extra) => (s.dms[dmKey(a, b)] ||= []).push({ id: uid(), ts: now, ...extra });
    const activeCount = id => s.games.filter(g => !g.done && g.players.includes(id)).length;
    const save = () => { localStorage.setItem(KEY, JSON.stringify(s)); return { ok: true }; };
    const start = g => { s.eng[g.gid] = (g.type === "imposter" ? im : e).createGame(g.players, g.opts, now); g.started = true; };
    const finish = g => {
      const eg = s.eng[g.gid]; if (eg.status !== "done" || eg.finalized) return;
      eg.finalized = true;
      const winners = eg.winners || [eg.winner]; // teams / imposter: several winners
      const isImp = g.type === "imposter", bucket = isImp ? s.iwins : s.wins; // imposter wins are counted separately
      for (const w of winners) bucket[w] = (bucket[w] || 0) + 1;
      say("result", { game: g.name, winner: eg.winner, winners, players: eg.order, left: eg.hands ? Object.fromEntries(eg.order.map(id => [id, eg.hands[id].length])) : undefined, kind: isImp ? "imposter" : "ocho", imp: isImp ? { secret: eg.secret, imps: eg.imps } : undefined }); g.done = true;
    };

    // Mock only: bots fill every empty slot straight away and the game starts.
    const fillBots = g => {
      if (g.type === "imposter") return; // imposter games wait for the host to press Play
      for (const p of c.players) { if (g.players.length >= g.slots) break; if (!g.players.includes(p.id) && (!g.invited || g.invited === p.id)) g.players.push(p.id); }
      if (g.players.length >= g.slots) start(g);
    };

    if (route === "players") return { appName: c.appName, players: c.players.map(p => ({ id: p.id, name: p.name })) };

    if (route.startsWith("poll")) {
      const id = params.get("id"), gid = params.get("gid"), dms = {};
      for (const [k, l] of Object.entries(s.dms)) if (k.split("|").includes(id)) dms[k] = l;
      // safety net: any of your lobbies still open gets bots
      for (const g of s.games) if (!g.started && g.players.includes(id)) fillBots(g);
      // the running game you are looking at: timeouts + one bot move per poll
      let play = null;
      const mineAll = s.games.filter(g => g.started && g.players.includes(id));
      const mine = mineAll.find(g => g.gid === gid) || mineAll.find(g => !g.done) || mineAll[0];
      if (mine) {
        const eg = s.eng[mine.gid];
        if (mine.type === "imposter") { im.tick(eg, now); im.botStep(eg, eg.order.filter(x => x !== id), now); finish(mine); play = { gid: mine.gid, ...im.viewFor(eg, id, now) }; }
        else {
        e.tick(eg, now);
        if (eg.status === "play" && eg.order[eg.turn] !== id && now - eg.turnStart > 900) { e.botMove(eg, now); finish(mine); }
        play = { gid: mine.gid, ...e.viewFor(eg, id, now) };
        }
      }
      save();
      const games = s.games.filter(g => !g.invited || g.players.includes(id) || g.invited === id);
      return { players: view(), online: c.players.map(p => p.id), chat: s.chat.slice(-150), gchat: play ? s.gchat.filter(m => m.gid === play.gid).slice(-30) : [], games, dms, play, gameTypes: TYPES };
    }

    const me = body.id, err = x => ({ error: x });
    let playOut = null;
    if (!known(me)) return err("unknown player");

    if (route === "chat") {
      const text = String(body.text || "").trim(), sticker = body.sticker || "";
      if (!text && !sticker) return err("empty");
      if (body.gid) { s.gchat.push({ id: uid(), ts: now, gid: body.gid, type: sticker ? "sticker" : "msg", from: me, text, sticker }); s.gchat = s.gchat.slice(-150); } // in-game chat: never shown in the lobby chat
      else say(sticker ? "sticker" : "msg", { from: me, text, sticker });
    } else if (route === "dm") {
      const text = String(body.text || "").trim();
      if (!known(body.to) || body.to === me || !text) return err("bad message");
      sayDm(me, body.to, { from: me, text });
    } else if (route === "profile") {
      const pr = s.profiles[me] ||= {};
      if (typeof body.nick === "string" && body.nick.trim()) pr.nick = body.nick.trim().slice(0, 20);
      if (body.icon) pr.icon = body.icon;
    } else if (route === "game/create") {
      if (activeCount(me) >= MAX_GAMES) return err("You can be in 5 games at most.");
      const t = TYPES.find(x => x.id === body.type) || TYPES[0], target = body.target && known(body.target) && body.target !== me ? body.target : null;
      if (t.id === "imposter") {
        const imps = Math.min(3, Math.max(1, parseInt(body.imposters) || 1));
        s.games.push({ gid: uid(), type: "imposter", name: "Guess the Imposter", opts: { imposters: imps, anon: body.anon !== false }, host: me, slots: 99, open: true, players: [me], invited: null, createdAt: now });
        return save();
      }
      const mode = ["normal", "chaotic", "custom"].includes(body.mode) ? body.mode : "normal", tk = !target && (body.team === true ? "2v2" : e.TEAM_MODES[body.team] ? body.team : null);
      const slots = target ? 2 : tk ? e.teamSize(tk) : Math.min(8, Math.max(2, parseInt(body.size) || 2));
      let custom = null;
      if (mode === "custom") { const r = e.sanitizeCustom(body.custom, slots); if (r.error) return err(r.error); custom = r.custom; }
      const name = "Ocho" + (mode === "chaotic" ? " Chaotic" : mode === "custom" ? " Custom" : "") + (tk ? " " + tk : "") + (body.blitz ? " Blitz" : "");
      s.games.push({ gid: uid(), type: t.id, name, opts: { mode, blitz: !!body.blitz, team: tk || false, custom }, host: me, slots, players: [me], invited: target, createdAt: now }); fillBots(s.games[s.games.length - 1]);
      if (target) sayDm(me, target, { from: me, text: `challenged you to a 1v1 of ${t.name}. Join from the Games tab.`, system: true });
    } else if (route === "game/join") {
      const g = s.games.find(x => x.gid === body.gid);
      if (!g || g.started) return err("Game is gone.");
      if (g.players.includes(me)) return err("You're already in this game.");
      if (activeCount(me) >= MAX_GAMES) return err("You can be in 5 games at most.");
      if (g.invited && g.invited !== me) return err("This 1v1 is for someone else.");
      if (g.players.length >= g.slots) return err("Game is full.");
      g.players.push(me);
      if (g.players.length === g.slots) start(g);
    } else if (route === "game/start") {
      // host presses Play. Mock only: bots fill the empty seats up to the minimum so you can always test.
      const g = s.games.find(x => x.gid === body.gid);
      if (!g || g.started || g.type !== "imposter" || g.host !== me) return err("Can't start this game.");
      for (const p of c.players) { if (g.players.length >= im.minPlayers(g.opts.imposters)) break; if (!g.players.includes(p.id)) g.players.push(p.id); }
      const er = im.startError(g.players.length, g.opts.imposters); if (er) return err(er);
      start(g);
    } else if (route === "game/cancel") {
      // host can cancel any time; any player can cancel once the game has started
      const g = s.games.find(x => x.gid === body.gid);
      if (g && (g.host === me || (g.started && g.players.includes(me)))) { s.games = s.games.filter(x => x !== g); delete s.eng[g.gid]; }
    } else if (route === "game/leave") {
      const g = s.games.find(x => x.gid === body.gid && !x.started && x.players.includes(me));
      if (g) { g.players = g.players.filter(p => p !== me); if (!g.players.length) s.games = s.games.filter(x => x !== g); else if (g.host === me) g.host = g.players[0]; }
    } else if (route === "ocho/act") {
      const g = s.games.find(x => x.gid === body.gid), eg = s.eng[body.gid];
      if (!g || !eg || !eg.order.includes(me)) return err("You're not in this game.");
      const er = e.act(eg, me, body, now);
      if (er) return err(er);
      finish(g);
      playOut = { gid: body.gid, ...e.viewFor(eg, me, now) };
    } else if (route === "ocho/close") {
      const g = s.games.find(x => x.gid === body.gid && x.done && x.players.includes(me));
      if (g) s.games = s.games.filter(x => x !== g); // bots never close, so drop the whole game
    } else if (route === "imp/act") {
      const g = s.games.find(x => x.gid === body.gid), eg = s.eng[body.gid];
      if (!g || !eg || !eg.order.includes(me)) return err("You're not in this game.");
      im.tick(eg, now);
      const er = im.act(eg, me, body, now);
      if (er) return err(er);
      finish(g);
      playOut = { gid: body.gid, ...im.viewFor(eg, me, now) };
    } else if (route === "imp/close") {
      const g = s.games.find(x => x.gid === body.gid && x.done && x.players.includes(me));
      if (g) s.games = s.games.filter(x => x !== g);
    } else return err("not found");
    return playOut ? { ...save(), play: playOut } : save();
  }

  window.fetch = async (url, opts) => {
    const u = String(url);
    if (!u.startsWith("/api/")) return real(url, opts);
    if (!window.__mockLogged) try {
      const r = await real(url, opts);
      if (r.ok || (r.headers.get("content-type") || "").includes("json")) return r;
    } catch {}
    if (!window.__mockLogged) { window.__mockLogged = true; console.info("[mock-api] no backend found, using local preview data"); }
    const q = new URL(u, location.origin);
    try {
      return json(await handle(q.pathname.replace(/^\/api\//, "") + (q.search ? "?" : ""), opts?.body ? JSON.parse(opts.body) : {}, q.searchParams));
    } catch (err) { console.error("[mock-api]", err); return json({ error: "Mock error: " + err.message }); }
  };
})();