// Ocho game engine. Pure logic, shared by the Netlify function and the local mock.
export const COLORS = ["green", "yellow", "red", "blue"];
export const TURN_MS = 30000;
const CHAOS = { red: "deadred", blue: "ghost", yellow: "thief", green: "poison" };
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const isNum = c => /^\d$/.test(c.k);
const isStopper = c => c.k === "draw2" || c.k === "draw4" || c.k === "shield";

function buildDeck(chaotic) {
  const d = []; let id = 1;
  const add = (c, k, n) => { for (let i = 0; i < n; i++) d.push({ id: id++, c, k }); };
  for (const c of COLORS) {
    for (let n = 1; n <= 9; n++) add(c, String(n), 2);
    add(c, "skip", 2); add(c, "reverse", 2); add(c, "draw2", 2);
  }
  add("wild", "draw4", 2); add("wild", "shield", 2); add("wild", "xray", 4);
  if (chaotic) for (const [c, k] of Object.entries(CHAOS)) add(c, k, 2);
  return shuffle(d);
}

export function createGame(ids, chaotic, now) {
  const g = { chaotic: !!chaotic, order: shuffle([...ids]), hands: {}, deck: buildDeck(chaotic), discard: [], dir: 1, pending: 0, pendingFrom: null, poison: {}, reveals: {}, fx: null, last: null, status: "play", winner: null, seq: 0, turn: 0 };
  ids.forEach(id => (g.hands[id] = []));
  for (let i = 0; i < 8; i++) for (const id of ids) g.hands[id].push(g.deck.pop());
  let t;
  do { t = g.deck.pop(); if (!isNum(t)) g.deck.unshift(t); } while (!isNum(t));
  g.top = t; g.color = t.c; g.turnStart = now; g.deadline = now + TURN_MS;
  return g;
}

const cur = g => g.order[g.turn];
const nextIdx = (g, i, k = 1) => { const n = g.order.length; return (((i + g.dir * k) % n) + n) % n; };
const setTurn = (g, i, now) => { g.turn = i; g.turnStart = now; g.deadline = now + TURN_MS; };
const mkfx = (g, type, by, extra = {}) => ({ seq: ++g.seq, type, by, targets: [], ...extra });

function draw(g, id, n) {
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

export function canPlay(g, card) {
  if (g.pending > 0) return isStopper(card);
  return card.c === "wild" || card.c === g.color || card.k === g.top.k;
}

export function act(g, pid, a, now) {
  if (g.status !== "play") return "Game is over.";
  if (cur(g) !== pid) return "Not your turn.";
  const i = g.turn, n = g.order.length;

  if (a.type === "draw") {
    const k = g.pending > 0 ? g.pending : 1;
    g.pending = 0; g.fx = null;
    draw(g, pid, k); tickPoison(g, pid, false);
    g.last = { seq: ++g.seq, pid, type: a.timeout ? "timeout" : "draw", n: k };
    setTurn(g, nextIdx(g, i), now);
    return null;
  }
  if (a.type !== "play") return "Bad action.";

  const hand = g.hands[pid], ci = hand.findIndex(c => c.id === a.cardId);
  if (ci < 0) return "Card not in hand.";
  const card = hand[ci];
  if (!canPlay(g, card)) return "You can't play that card.";
  let color = card.c;
  if (card.c === "wild") { if (!COLORS.includes(a.color)) return "Pick a color."; color = a.color; }

  hand.splice(ci, 1);
  g.discard.push(g.top); g.top = card; g.color = color; g.fx = null;
  g.last = { seq: ++g.seq, pid, type: "play", card };
  if (!hand.length) { g.status = "done"; g.winner = pid; return null; }

  let nt = nextIdx(g, i);
  const others = g.order.filter(x => x !== pid);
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
      if (g.pending > 0) { const v = g.pendingFrom; draw(g, v, g.pending); g.pending = 0; g.fx = mkfx(g, "shield", pid, { targets: [v] }); }
      else g.fx = mkfx(g, "shield", pid);
      break;
    }
    case "xray": {
      const r = {};
      for (const o of others) if (g.hands[o].length) r[o] = g.hands[o][rnd(g.hands[o].length)];
      g.reveals[pid] = r; g.fx = mkfx(g, "xray", pid);
      break;
    }
    case "deadred": {
      const t = others.filter(o => !g.hands[o].some(c => c.c === "red"));
      t.forEach(o => draw(g, o, 2));
      g.fx = mkfx(g, "deadred", pid, { targets: t });
      break;
    }
    case "ghost": {
      const min = Math.min(...others.map(o => g.hands[o].length));
      if (min <= 5) {
        const c = others.filter(o => g.hands[o].length === min), loser = c[rnd(c.length)];
        draw(g, loser, 2);
        g.fx = mkfx(g, c.length > 1 ? "wheel" : "ghost", pid, { cands: c, loser });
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

// Forced draw when the 30s turn timer runs out.
export function tick(g, now) {
  if (g.status !== "play" || now <= g.deadline) return false;
  act(g, cur(g), { type: "draw", timeout: true }, now);
  return true;
}

export function viewFor(g, pid, now) {
  const mine = [...(g.hands[pid] || [])];
  const ci = c => (c.c === "wild" ? 4 : COLORS.indexOf(c.c));
  mine.sort((a, b) => ci(a) - ci(b) || (isNum(a) ? +a.k : 100) - (isNum(b) ? +b.k : 100) || a.k.localeCompare(b.k));
  const myTurn = g.status === "play" && cur(g) === pid;
  const reveals = {};
  for (const [o, card] of Object.entries(g.reveals[pid] || {})) if ((g.hands[o] || []).some(c => c.id === card.id)) reveals[o] = card;
  return {
    status: g.status, winner: g.winner, chaotic: g.chaotic,
    order: g.order.map(id => ({ id, count: g.hands[id].length, poison: g.poison[id] || 0 })),
    turn: cur(g), dir: g.dir, top: g.top, color: g.color, pending: g.pending,
    deadline: g.deadline, now, deck: g.deck.length,
    hand: mine, playable: myTurn ? mine.filter(c => canPlay(g, c)).map(c => c.id) : [],
    reveals, fx: g.fx, last: g.last, pile: g.discard.slice(-5),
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