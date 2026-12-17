// Preview-only fake backend. Used automatically when /api isn't available (e.g. VS Code Go Live).
// Data lives in this browser's localStorage. Everyone counts as online. Never kicks in on Netlify.
// Other players are bots: they join your open games right away and play their turns automatically.
(() => {
  const real = window.fetch.bind(window);
  const base = new URL("../", document.currentScript.src).href; // project root (players.json + ocho-engine.mjs live there)
  const KEY = "mock-state";
  const MAX_GAMES = 5; // games one player can be in at the same time
  const TYPES = [
    { id: "pesten", name: "Pesten", desc: "Speel je hand leeg met gewone of Zweedse regels." },
    { id: "ocho", name: "Ocho", desc: "Speel dezelfde kleur of waarde en raak als eerste je kaarten kwijt." },
    { id: "imposter", name: "Wie is de imposter?", desc: "Ontmasker de imposter aan de hand van woorden. Vanaf 3 spelers." },
    { id: "bimbam", name: "Bim Bam Baap", desc: "Speel hardop met thema’s en een beginletter. Vanaf 2 spelers." },
  ];
  const uid = () => Math.random().toString(36).slice(2, 10);
  const dmKey = (a, b) => [a, b].sort().join("|");
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{"profiles":{},"wins":{},"iwins":{},"chat":[],"gchat":[],"games":[],"dms":{},"eng":{}}');
  let cfg, E, I, B;
  const getCfg = async () => cfg || (cfg = await (await real(base + "players.json")).json());
  const getE = async () => E || (E = await import(base + "ocho-engine.mjs"));
  const getI = async () => I || (I = await import(base + "imposter-engine.mjs"));
  const getB = async () => B || (B = await import(base + "bimbam-engine.mjs"));
  const json = d => new Response(JSON.stringify(d), { headers: { "content-type": "application/json" } });

  async function handle(route, body, params) {
    const c = await getCfg(), e = await getE(), im = await getI(), bb = await getB(), pe = await import(base + "pesten-engine.mjs?v=16"), s = load(), now = Date.now();
    s.eng ||= {}; s.dms ||= {}; s.chat ||= []; s.gchat ||= []; s.games ||= []; s.wins ||= {}; s.iwins ||= {}; s.profiles ||= {};
    const WEEK = 6048e5; // chat and DMs older than a week are removed
    s.chat = s.chat.filter(m => now - m.ts < WEEK);
    for (const k of Object.keys(s.dms)) s.dms[k] = s.dms[k].filter(m => now - m.ts < WEEK);
    s.gchat = s.gchat.filter(m => s.games.some(g => g.gid === m.gid)); // in-game chat lives and dies with its game
    const known = id => c.players.some(p => p.id === id);
    const view = () => c.players.map(p => { const pr = s.profiles[p.id] || {}; return { id: p.id, name: p.name, nick: pr.nick || p.nick || p.name, icon: pr.icon || null, wins: s.wins[p.id] || 0, pwins: s.pwins?.[p.id] || 0, iwins: s.iwins[p.id] || 0 }; });
    const say = (type, extra) => s.chat.push({ id: uid(), ts: now, type, ...extra });
    const sayDm = (a, b, extra) => (s.dms[dmKey(a, b)] ||= []).push({ id: uid(), ts: now, ...extra });
    const activeCount = id => s.games.filter(g => !g.done && g.players.includes(id)).length;
    const save = () => { localStorage.setItem(KEY, JSON.stringify(s)); return { ok: true }; };
    const start = g => { if (g.type === "bimbam") Object.assign(g.opts, { host: g.host, extra: (s.themes || []).map(t => t.theme) }); s.eng[g.gid] = (g.type === "pesten" ? pe : g.type === "imposter" ? im : g.type === "bimbam" ? bb : e).createGame(g.players, g.opts, now); g.started = true; };
    const finish = g => {
      const eg = s.eng[g.gid]; if (eg.status !== "done" || eg.finalized) return;
      eg.finalized = true;
      if (g.type === "bimbam") { say("sys", { from: g.host, system: true, text: `heeft Bim Bam Baap beëindigd.` }); g.done = true; return; }
      const winners = eg.winners || [eg.winner]; // teams / imposter: several winners
      const isImp = g.type === "imposter", bucket = g.type === "pesten" ? (s.pwins ||= {}) : isImp ? s.iwins : s.wins; // imposter wins are counted separately
      for (const w of winners) bucket[w] = (bucket[w] || 0) + 1;
      say("result", { game: g.name, winner: eg.winner, winners, players: eg.order, left: eg.hands ? Object.fromEntries(eg.order.map(id => [id, eg.hands[id].length])) : undefined, kind: g.type, imp: isImp ? { secret: eg.secret, imps: eg.imps } : undefined }); g.done = true;
    };

    // Mock only: bots fill every empty slot straight away and the game starts.
    const fillBots = g => {
      if (g.open) return; // open games (imposter, bimbam) wait for the host to press Play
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
        if (mine.type === "pesten") {
          if (eg.setup) for (const bot of eg.order) if (bot !== id && !eg.ready.includes(bot)) pe.act(eg,bot,{type:"ready"},now);
          if (!eg.setup && eg.status === "playing" && eg.order[eg.turn] !== id && now - eg.turnStart > 900) { pe.botMove(eg, now); finish(mine); }
          play = { gid: mine.gid, ...pe.viewFor(eg, id, now) };
        } else if (mine.type === "bimbam") { bb.tick(eg, now); bb.botStep(eg, eg.order.filter(x => x !== id), now); finish(mine); play = { gid: mine.gid, ...bb.viewFor(eg, id, now) }; }
        else if (mine.type === "imposter") { im.tick(eg, now); im.botStep(eg, eg.order.filter(x => x !== id), now); finish(mine); play = { gid: mine.gid, ...im.viewFor(eg, id, now) }; }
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
    if (!known(me)) return err("Onbekende speler");

    if (route === "bbb/themes") {
      const log = s.themes ||= [];
      const theme = bb.cleanTheme(body.theme);
      if (theme && !log.some(t => t.theme.toLowerCase() === theme.toLowerCase())) {
        log.unshift({ theme, by: me, ts: Date.now() });
        save();
      }
      return { log };
    }
    if (route === "chat") {
      const text = String(body.text || "").trim(), sticker = body.sticker || "";
      if (!text && !sticker) return err("Leeg bericht");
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
      if (activeCount(me) >= MAX_GAMES) return err("Je kunt aan maximaal 5 spellen meedoen.");
      const t = TYPES.find(x => x.id === body.type) || TYPES[0], target = body.target && known(body.target) && body.target !== me ? body.target : null;
      if (t.id === "pesten") {
        const game = { gid: uid(), type: "pesten", name: body.palace === true ? "Zweeds Pesten" : "Pesten", opts: { palace: body.palace === true }, host: me,
        slots: target ? 2 : Math.max(2, Math.min(body.palace === true ? 5 : 6, parseInt(body.size) || 4)),
        players: [me], invited: target, createdAt: Date.now() };
        s.games.push(game);
        fillBots(game);
        return save();
      }
      if (t.id === "bimbam") {
        const secs = [30, 60, 90].includes(+body.secs) ? +body.secs : 60, turns = [5, 10].includes(+body.turns) ? +body.turns : 0, cats = bb.CATS.filter(x => (body.cats || []).includes(x));
        if (!cats.length) return err("Pick at least one category.");
        s.games.push({ gid: uid(), type: "bimbam", name: "Bim Bam Baap", opts: { secs, turns, cats, host: me }, host: me, slots: 99, open: true, players: [me], invited: null, createdAt: now });
        return save();
      }
      if (t.id === "imposter") {
        const imps = Math.min(3, Math.max(1, parseInt(body.imposters) || 1));
        s.games.push({ gid: uid(), type: "imposter", name: "Wie is de imposter?", opts: { imposters: imps, anon: body.anon !== false }, host: me, slots: 99, open: true, players: [me], invited: null, createdAt: now });
        return save();
      }
      const mode = ["normal", "chaotic", "custom"].includes(body.mode) ? body.mode : "normal", tk = !target && (body.team === true ? "2v2" : e.TEAM_MODES[body.team] ? body.team : null);
      const slots = target ? 2 : tk ? e.teamSize(tk) : Math.min(8, Math.max(2, parseInt(body.size) || 2));
      let custom = null;
      if (mode === "custom") { const r = e.sanitizeCustom(body.custom, slots); if (r.error) return err(r.error); custom = r.custom; }
      const name = "Ocho" + (mode === "chaotic" ? " Chaotisch" : mode === "custom" ? " Aangepast" : "") + (tk ? " " + tk : "") + (body.blitz ? " Blitz" : "");
      s.games.push({ gid: uid(), type: t.id, name, opts: { mode, blitz: !!body.blitz, team: tk || false, custom }, host: me, slots, players: [me], invited: target, createdAt: now }); fillBots(s.games[s.games.length - 1]);
      if (target) sayDm(me, target, { from: me, text: `daagt je uit voor een potje ${t.name}. Doe mee via Spellen.`, system: true });
    } else if (route === "game/join") {
      const g = s.games.find(x => x.gid === body.gid);
      if (!g || g.started) return err("Dit spel bestaat niet meer.");
      if (g.players.includes(me)) return err("Je speelt al mee.");
      if (activeCount(me) >= MAX_GAMES) return err("Je kunt aan maximaal 5 spellen meedoen.");
      if (g.invited && g.invited !== me) return err("Deze uitdaging is voor iemand anders.");
      if (g.players.length >= g.slots) return err("Het spel zit vol.");
      g.players.push(me);
      if (g.players.length === g.slots) start(g);
    } else if (route === "game/start") {
      // host presses Play. Mock only: bots fill the empty seats up to the minimum so you can always test.
      const g = s.games.find(x => x.gid === body.gid);
      if (!g || g.started || !g.open || g.host !== me) return err("Kan het spel niet starten.");
      for (const p of c.players) { if (g.players.length >= (g.type === "bimbam" ? bb : im).minPlayers(g.opts.imposters)) break; if (!g.players.includes(p.id)) g.players.push(p.id); }
      const er = (g.type === "bimbam" ? bb : im).startError(g.players.length, g.opts.imposters); if (er) return err(er);
      start(g);
    } else if (route === "game/cancel") {
      // host can cancel any time; any player can cancel once the game has started
      const g = s.games.find(x => x.gid === body.gid);
      if (g && (g.host === me || (g.started && g.players.includes(me)))) { s.games = s.games.filter(x => x !== g); delete s.eng[g.gid]; }
    } else if (route === "game/leave") {
      const g = s.games.find(x => x.gid === body.gid && !x.started && x.players.includes(me));
      if (g) { g.players = g.players.filter(p => p !== me); if (!g.players.length) s.games = s.games.filter(x => x !== g); else if (g.host === me) g.host = g.players[0]; }
    } else if (route === "ocho/act" || route === "pesten/act") {
      const g = s.games.find(x => x.gid === body.gid), eg = s.eng[body.gid];
      if (!g || !eg || !eg.order.includes(me)) return err("Je doet niet mee aan dit spel.");
      if (route !== g.type + "/act") return err("Ongeldig spel.");
      const engine = g.type === "pesten" ? pe : e;
      const er = engine.act(eg, me, body, now);
      if (er) return err(er);
      finish(g);
      playOut = { gid: body.gid, ...engine.viewFor(eg, me, now) };
    } else if (route === "ocho/close" || route === "pesten/close") {
      const g = s.games.find(x => x.gid === body.gid && x.done && x.players.includes(me));
      if (g) s.games = s.games.filter(x => x !== g); // bots never close, so drop the whole game
    } else if (route === "imp/act") {
      const g = s.games.find(x => x.gid === body.gid), eg = s.eng[body.gid];
      if (!g || !eg || !eg.order.includes(me)) return err("Je doet niet mee aan dit spel.");
      im.tick(eg, now);
      const er = im.act(eg, me, body, now);
      if (er) return err(er);
      finish(g);
      playOut = { gid: body.gid, ...im.viewFor(eg, me, now) };
    } else if (route === "imp/close") {
      const g = s.games.find(x => x.gid === body.gid && x.done && x.players.includes(me));
      if (g) s.games = s.games.filter(x => x !== g);
    } else if (route === "game/order") {
      // host decides the turn order before pressing Play
      const g = s.games.find(x => x.gid === body.gid), o = Array.isArray(body.order) ? body.order : [];
      if (!g || g.started || g.host !== me) return err("Can't change the order.");
      if (o.length !== g.players.length || new Set(o).size !== o.length || !g.players.every(p => o.includes(p))) return err("Bad order.");
      g.players = o.slice();
    } else if (route === "bbb/act") {
      const g = s.games.find(x => x.gid === body.gid), eg = s.eng[body.gid];
      if (!g || !eg || !eg.order.includes(me)) return err("Je doet niet mee aan dit spel.");
      bb.tick(eg, now);
      const er = bb.act(eg, me, body, now);
      if (er) return err(er);
      finish(g);
      playOut = { gid: body.gid, ...bb.viewFor(eg, me, now) };
    } else if (route === "bbb/close") {
      const g = s.games.find(x => x.gid === body.gid && x.done && x.players.includes(me));
      if (g) s.games = s.games.filter(x => x !== g);
    } else return err("Niet gevonden");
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