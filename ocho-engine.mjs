// Ocho game engine. Pure logic, shared by the Netlify function and the local mock.
export const COLORS = ["green", "yellow", "red", "blue"];
export const TURN_MS = 30000;
export const BLITZ_MS = 7000;
// Blue Ghost tie-break wheel: the loser's 2 cards are only dealt this long after the wheel starts (wheel animation ~4.6s max + poll delay),
// or right before anybody's next action, whichever comes first. Keeps the result a surprise.
export const WHEEL_MS = 7000;
// Team modes: t teams x k players. Seats alternate team 0,1,(2),0,1,(2)... so teammates never sit next to each other.
export const TEAM_MODES = { "2v2": { t: 2, k: 2 }, "3v3": { t: 2, k: 3 }, "2v2v2": { t: 3, k: 2 } };
export const teamSize = m => (TEAM_MODES[m] ? TEAM_MODES[m].t * TEAM_MODES[m].k : 0);
const CHAOS = { red: "deadred", blue: "ghost", yellow: "thief", green: "poison" };
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const isNum = c => /^\d$/.test(c.k);
const isStopper = c => c.k === "draw2" || c.k === "draw4" || c.k === "shield";

// Custom deck: how many of each card. Coloured cards are counted PER COLOUR (x4), wild cards in total.
export const CUSTOM_KEYS = ["1","2","3","4","5","6","7","8","9","skip","reverse","draw2","draw4","shield","xray","deadred","ghost","thief","poison"];
const WILD_KEYS = ["draw4","shield","xray"];
export const defaultCustom = () => Object.fromEntries(CUSTOM_KEYS.map(k => [k, WILD_KEYS.includes(k) ? (k === "xray" ? 4 : 2) : /^(deadred|ghost|thief|poison)$/.test(k) ? 0 : 2]));
export const customMax = () => 10;
export const customTotal = c => CUSTOM_KEYS.reduce((t, k) => t + (c[k] || 0) * (WILD_KEYS.includes(k) ? 1 : 4), 0);
// Returns { custom } (clean counts) or { error }.
export function sanitizeCustom(raw, players) {
  const c = {};
  for (const k of CUSTOM_KEYS) c[k] = Math.max(0, Math.min(customMax(k), parseInt(raw?.[k]) || 0));
  if (!"123456789".split("").some(k => c[k] > 0)) return { error: "Kies minstens één cijferkaart." };
  const need = players * 8 + 12;
  if (customTotal(c) < need) return { error: `Te weinig kaarten. Je hebt ${customTotal(c)} kaarten en je hebt er minstens zoveel nodig: ${need}.` };
  return { custom: c };
}

function buildDeck(o) {
  const d = []; let id = 1;
  const add = (c, k, n) => { for (let i = 0; i < n; i++) d.push({ id: id++, c, k }); };
  if (o.mode === "custom") {
    const n = o.custom;
    for (const c of COLORS) {
      for (let k = 1; k <= 9; k++) add(c, String(k), n[k]);
      for (const k of ["skip", "reverse", "draw2"]) add(c, k, n[k]);
    }
    for (const k of WILD_KEYS) add("wild", k, n[k]);
    for (const [c, k] of Object.entries(CHAOS)) add(c, k, n[k]);
    return shuffle(d);
  }
  for (const c of COLORS) {
    for (let n = 1; n <= 9; n++) add(c, String(n), 2);
    add(c, "skip", 2); add(c, "reverse", 2); add(c, "draw2", 2);
  }
  add("wild", "draw4", 2); add("wild", "shield", 2); add("wild", "xray", 4);
  if (o.mode === "chaotic") for (const [c, k] of Object.entries(CHAOS)) add(c, k, 2);
  return shuffle(d);
}

// opts: { mode: "normal"|"chaotic"|"custom", blitz, team ("2v2" | "3v3" | "2v2v2", needs that many players; true = "2v2"), custom }. A bare boolean still means "chaotic".
export function createGame(ids, opts, now) {
  const o = typeof opts === "object" && opts ? { ...opts } : { mode: opts ? "chaotic" : "normal" };
  o.mode ||= "normal";
  if (o.mode === "custom") { const r = sanitizeCustom(o.custom, ids.length); o.custom = r.custom || defaultCustom(); }
  const tk = o.team === true ? "2v2" : TEAM_MODES[o.team] ? o.team : null, team = !!tk && teamSize(tk) === ids.length;
  const sh = shuffle([...ids]);
  // Seats alternate team 0,1,(2),0,1,(2): teammates never sit next to each other (in 2v2 and 2v2v2 a teammate sits directly opposite).
  const teams = team ? Object.fromEntries(sh.map((id, i) => [id, i % TEAM_MODES[tk].t])) : null;
  const chaotic = o.mode === "chaotic" || (o.mode === "custom" && ["deadred", "ghost", "thief", "poison"].some(k => o.custom[k] > 0));
  const g = { mode: o.mode, chaotic, blitz: !!o.blitz, turnMs: o.blitz ? BLITZ_MS : TURN_MS, teams, teamMode: team ? tk : null, order: sh, hands: {}, deck: buildDeck(o), discard: [], dir: 1, pending: 0, pendingFrom: null, poison: {}, reveals: {}, fx: null, last: null, drawEv: null, dq: null, status: "play", winner: null, winners: null, seq: 0, turn: 0 };
  ids.forEach(id => (g.hands[id] = []));
  for (let i = 0; i < 8; i++) for (const id of ids) g.hands[id].push(g.deck.pop());
  let t;
  do { t = g.deck.pop(); if (!isNum(t)) g.deck.unshift(t); } while (!isNum(t));
  g.top = t; g.color = t.c; g.turnStart = now; g.deadline = now + g.turnMs;
  return g;
}

const cur = g => g.order[g.turn];
const nextIdx = (g, i, k = 1) => { const n = g.order.length; return (((i + g.dir * k) % n) + n) % n; };
const setTurn = (g, i, now) => { g.turn = i; g.turnStart = now; g.deadline = now + g.turnMs; };
const matesOf = (g, id) => (g.teams ? g.order.filter(x => x !== id && g.teams[x] === g.teams[id]) : []);
const foes = (g, id) => { const m = matesOf(g, id); return g.order.filter(x => x !== id && !m.includes(x)); }; // who card effects can hit (never your teammates)
const mkfx = (g, type, by, extra = {}) => ({ seq: ++g.seq, type, by, targets: [], ...extra });

function draw(g, id, n) {
  if (g.dq && n > 0) g.dq.push({ pid: id, n });
  for (let i = 0; i < n; i++) {
    if (!g.deck.length) g.deck = shuffle(g.discard.splice(0));
    if (!g.deck.length) break;
    g.hands[id].push(g.deck.pop());
  }
}
// Poisoned players take an extra card at the end of their turn, twice, unless they play a green card.
function tickPoison(g, id, playedGreen) {
  if (!g.poison[id]) return;
  if (playedGreen) { delete g.poison[id]; return; }
  draw(g, id, 1);
  if (--g.poison[id] <= 0) delete g.poison[id];
}

// Deals a delayed penalty (Blue Ghost wheel). Applied once its time is up, or (force) right before the next action.
function settle(g, now, force) {
  const f = g.fx;
  if (!f || !f.pendingDraw || (!force && now < f.applyAt)) return false;
  g.dq = [];
  draw(g, f.loser, f.pendingDraw);
  f.pendingDraw = 0;
  g.drawEv = { seq: ++g.seq, items: g.dq.map(d => ({ ...d })) };
  g.dq = null;
  return true;
}

export function canPlay(g, card) {
  if (g.pending > 0) return g.reflect ? card.k === "shield" : isStopper(card);
  return card.c === "wild" || card.c === g.color || card.k === g.top.k;
}

// Every act() collects who had to draw how many cards (g.drawEv), so all players see the same "cards fly to X" animation.
export function act(g, pid, a, now) {
  if (g.status === "play" && cur(g) === pid) settle(g, now, true);
  g.dq = [];
  const r = actInner(g, pid, a, now);
  if (!r && g.dq.length) {
    const m = new Map(); for (const d of g.dq) m.set(d.pid, (m.get(d.pid) || 0) + d.n);
    g.drawEv = { seq: ++g.seq, items: [...m].map(([p, n]) => ({ pid: p, n })) };
  }
  g.dq = null;
  return r;
}
function actInner(g, pid, a, now) {
  if (g.status !== "play") return "Het spel is afgelopen.";
  if (cur(g) !== pid) return "Je bent niet aan de beurt.";
  const i = g.turn, n = g.order.length;

  if (a.type === "draw") {
    const k = g.pending > 0 ? g.pending : 1;
    g.pending = 0; g.fx = null;
    draw(g, pid, k); tickPoison(g, pid, false);
    g.last = { seq: ++g.seq, pid, type: a.timeout ? "timeout" : "draw", n: k };
    setTurn(g, g.reflect ? g.resume : nextIdx(g, i), now); g.reflect = false;
    return null;
  }
  if (a.type !== "play") return "Ongeldige actie.";

  const hand = g.hands[pid], ci = hand.findIndex(c => c.id === a.cardId);
  if (ci < 0) return "Je hebt die kaart niet.";
  const card = hand[ci];
  if (!canPlay(g, card)) return "Die kaart mag nu niet.";
  let color = card.c;
  if (card.c === "wild") { if (!COLORS.includes(a.color)) return "Kies een kleur."; color = a.color; }

  hand.splice(ci, 1);
  g.discard.push(g.top); g.top = card; g.color = color; g.fx = null;
  g.last = { seq: ++g.seq, pid, type: "play", card, color };
  if (!hand.length) { g.status = "done"; g.winner = pid; g.winners = g.teams ? [pid, ...matesOf(g, pid)] : [pid]; return null; }

  let nt = nextIdx(g, i);
  const others = foes(g, pid);
  switch (card.k) {
    case "skip": nt = nextIdx(g, i, 2); break;
    case "reverse": g.dir *= -1; nt = n === 2 ? i : nextIdx(g, i); break;
    case "draw2": case "draw4": {
      g.pending += card.k === "draw2" ? 2 : 4; g.pendingFrom = pid;
      const ti = nextIdx(g, i), t = g.order[ti];
      if (g.hands[t].some(isStopper)) nt = ti; // they may stack or shield
      else { draw(g, t, g.pending); g.pending = 0; tickPoison(g, t, false); nt = nextIdx(g, ti); }
      break;
    }
    case "shield": {
      if (g.pending > 0) {
        const v = g.pendingFrom;
        if (!g.reflect) g.resume = nt;
        g.fx = mkfx(g, "shield", pid, { targets: [v] });
        g.reflect = g.hands[v].some(c => c.k === "shield");
        if (g.reflect) {
          nt = g.order.indexOf(v);
          g.pendingFrom = pid;
        } else {
          draw(g, v, g.pending);
          g.pending = 0;
          nt = g.resume;
        }
      }
      else g.fx = mkfx(g, "shield", pid);
      break;
    }
    case "xray": {
      // Reveals stack: every X-Ray shows one MORE card of each opponent's hand (cards you already saw stay visible while they are in that hand).
      const mine = g.reveals[pid] ||= {};
      for (const o of others) {
        const seen = (mine[o] ||= []).filter(c => g.hands[o].some(h => h.id === c.id));
        const left = g.hands[o].filter(h => !seen.some(c => c.id === h.id));
        if (left.length) seen.push(left[rnd(left.length)]);
        mine[o] = seen;
      }
      g.fx = mkfx(g, "xray", pid);
      break;
    }
    case "deadred": {
      const t = others.filter(o => !g.hands[o].some(c => c.c === "red"));
      t.forEach(o => draw(g, o, 2));
      g.fx = mkfx(g, "deadred", pid, { targets: t });
      break;
    }
    case "ghost": {
      // Compare hands before the Ghost left the hand. Opponents win ties.
      const min = Math.min(hand.length + 1, ...others.map(o => g.hands[o].length));
      if (min <= 5) {
        const c = others.filter(o => g.hands[o].length === min);
        if (!c.length) c.push(pid);
        const loser = c[rnd(c.length)];
        if (c.length > 1) {
          // tie: wheel decides. The 2 cards are dealt AFTER the wheel (settle), so the result isn't spoiled.
          g.fx = mkfx(g, "wheel", pid, { cands: c, loser, pendingDraw: 2, applyAt: now + WHEEL_MS });
        } else {
          draw(g, loser, 2);
          g.fx = mkfx(g, "ghost", pid, { cands: c, loser });
        }
      } else g.fx = mkfx(g, "ghost", pid, { loser: null });
      break;
    }
    case "thief": {
      const t = g.order[nextIdx(g, i)], th = g.hands[t], wl = th.filter(c => !isNum(c));
      if (wl.length) {
        const take = wl[rnd(wl.length)];
        th.splice(th.indexOf(take), 1);
        const nums = hand.filter(isNum);
        if (nums.length) { const give = nums[rnd(nums.length)]; hand.splice(hand.indexOf(give), 1); th.push(give); }
        hand.push(take);
        g.fx = mkfx(g, "thief", pid, { targets: [t] });
      } else g.fx = mkfx(g, "thief", pid);
      break;
    }
    case "poison": {
      const t = g.order[nextIdx(g, i)];
      g.poison[t] = 2;
      g.fx = mkfx(g, "poison", pid, { targets: [t] });
      break;
    }
  }
  tickPoison(g, pid, card.c === "green");
  setTurn(g, nt, now);
  return null;
}

// Called on every poll: deals a due Ghost penalty, and forces a draw when the turn timer (30s, or 7s in Blitz) runs out. Returns true if the game changed.
export function tick(g, now) {
  const s = settle(g, now);
  if (g.status !== "play" || now <= g.deadline) return s;
  act(g, cur(g), { type: "draw", timeout: true }, now);
  return true;
}

export function viewFor(g, pid, now) {
  const mine = [...(g.hands[pid] || [])];
  const ci = c => (c.c === "wild" ? 4 : COLORS.indexOf(c.c));
  mine.sort((a, b) => ci(a) - ci(b) || (isNum(a) ? +a.k : 100) - (isNum(b) ? +b.k : 100) || a.k.localeCompare(b.k));
  const myTurn = g.status === "play" && cur(g) === pid;
  const reveals = {};
  for (const [o, list] of Object.entries(g.reveals[pid] || {})) {
    const l = list.filter(card => (g.hands[o] || []).some(c => c.id === card.id));
    if (l.length) reveals[o] = l;
  }
  const sortHand = h => [...h].sort((a, b) => ci(a) - ci(b) || (isNum(a) ? +a.k : 100) - (isNum(b) ? +b.k : 100) || a.k.localeCompare(b.k));
  const mates = matesOf(g, pid);
  return {
    status: g.status, winner: g.winner, winners: g.winners || (g.winner ? [g.winner] : null), chaotic: g.chaotic, mode: g.mode, blitz: g.blitz, turnMs: g.turnMs, team: !!g.teams, teamMode: g.teamMode || (g.teams ? "2v2" : null), myTeam: g.teams ? g.teams[pid] : null, mates,
    order: g.order.map(id => ({ id, count: g.hands[id].length, poison: g.poison[id] || 0, team: g.teams ? g.teams[id] : null })),
    turn: cur(g), dir: g.dir, top: g.top, color: g.color, pending: g.pending, reflect: !!g.reflect,
    deadline: g.deadline, now, deck: g.deck.length,
    hand: mine, playable: myTurn ? mine.filter(c => canPlay(g, c)).map(c => c.id) : [],
    mateHands: Object.fromEntries(mates.map(m => [m, sortHand(g.hands[m])])),
    reveals, fx: g.fx, last: g.last, draws: g.drawEv, pile: g.discard.slice(-5),
  };
}

// Simple bot (used by the local preview mock).
export function botMove(g, now) {
  const pid = cur(g), hand = g.hands[pid];
  const ok = hand.filter(c => canPlay(g, c));
  if (!ok.length) return act(g, pid, { type: "draw" }, now);
  const c = ok[rnd(ok.length)];
  const counts = {}; hand.forEach(h => { if (h.c !== "wild") counts[h.c] = (counts[h.c] || 0) + 1; });
  const color = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || COLORS[rnd(4)];
  return act(g, pid, { type: "play", cardId: c.id, color }, now);
}