export const suits = ["♥", "♦", "♣", "♠"];
const ranks = ["2","3","4","5","6","7","8","9","10","B","V","H","A"];
const special = ["2","7","8","B","A","Joker"];
function shuffle(cards) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function createGame(ids, opts, now) {
  const deck = suits.flatMap(s => ranks.map(r => ({ s, r, id: s + r })));
  if (opts?.palace) return palaceGame(ids,shuffle(deck),now);
  deck.push(...[1,2].map(n => ({ s: "", r: "Joker", id: "J" + n })));
  shuffle(deck);
  const top = deck.splice(deck.findIndex(c => !special.includes(c.r)), 1)[0];
  const hands = Object.fromEntries(ids.map(id => [id, deck.splice(0, 7)]));
  return { type: "pesten", order: [...ids], hands, deck, pile: [], top, suit: top.s,
    status: "playing", turn: 0, dir: 1, pending: 0, turnStart: now, last: null };
}

function allowed(g, c) {
  if (g.free) return true;
  if (g.pending) return c.r === "2" || c.r === "Joker";
  return c.r === "B" || c.r === "Joker" || c.s === g.suit || c.r === g.top.r;
}
export function act(g, pid, a, now) {
  if (g.palace) return palaceAct(g,pid,a,now);
  if (g.status !== "playing" || g.order[g.turn] !== pid) return "Je bent niet aan de beurt.";
  const hand = g.hands[pid];
  let step = 1;
  if (a.type === "draw") {
    if (g.free) return "Leg nu een kaart naar keuze.";
    const n = g.pending || 1;
    let taken = 0;
    while (taken < n) {
      if (!g.deck.length) g.deck = shuffle(g.pile.splice(0));
      if (!g.deck.length) break;
      hand.push(g.deck.pop());
      taken++;
    }
    g.free = g.pending > 0 && g.top.r === "Joker";
    if (g.free) step = 0;
    g.pending = 0;
    g.last = { pid, taken };
  } else if (a.type === "play") {
    const i = hand.findIndex(c => c.id === a.cardId);
    if (i < 0 || !allowed(g, hand[i])) return "Die kaart mag nu niet.";
    const c = hand[i];
    const choose = c.r === "B";
    if (choose && !suits.includes(a.suit)) return "Kies een kleur.";
    g.free = false;
    g.pile.push(g.top);
    g.top = hand.splice(i, 1)[0];
    g.suit = choose ? a.suit : c.s;
    g.last = { pid, card: c };
    if (!hand.length) {
      g.winner = pid;
      g.winners = [pid];
      g.status = "done";
      return null;
    }
    if (c.r === "2") g.pending += 2;
    if (c.r === "Joker") g.pending += 5;
    if (c.r === "7") step = 0;
    if (c.r === "8") step = 2;
    if (c.r === "A") g.dir *= -1;
  } else return "Ongeldige actie.";
  g.turn = (g.turn + g.dir * step + g.order.length) % g.order.length;
  g.turnStart = now;
  return null;
}

export function viewFor(g, pid, now) {
  if (g.palace) return palaceView(g,pid,now);
  const turn = g.order[g.turn], hand = g.hands[pid] || [];
  return { type: g.type, status: g.status, turn, hand, now, top: g.top, suit: g.suit, free: !!g.free,
    last: g.last, pending: g.pending, dir: g.dir, winner: g.winner,
    order: g.order.map(id => ({ id, count: g.hands[id].length })),
    playable: turn === pid && g.status === "playing" ? hand.filter(c => allowed(g,c)).map(c => c.id) : [] };
}
export function botMove(g, now) {
  if (g.palace) return palaceBot(g,now);
  const pid = g.order[g.turn], hand = g.hands[pid];
  const card = hand.find(c => allowed(g,c));
  return act(g, pid, card ? { type: "play", cardId: card.id, suit: hand.find(c => c.s)?.s || suits[0] } : { type: "draw" }, now);
}
function palaceGame(ids, deck, now) {
  const deal = () => Object.fromEntries(ids.map(id => [id, deck.splice(0,3)]));
  return { type:"pesten", palace:true, order:[...ids], hands:deal(), open:deal(), hidden:deal(),
    deck, pile:[], top:null, pending:0, dir:1, turn:0, turnStart:now, status:"playing",
    ready:[], setup:true, last:null };
}
function palaceAllowed(g,c) {
  if (!g.top || ["2","10"].includes(c.r)) return true;
  const r = ranks.indexOf(c.r), top = ranks.indexOf(g.top.r);
  return g.top.r === "7" ? r <= top : r >= top;
}
function palaceAct(g,pid,a,now) {
  const hand = g.hands[pid], open = g.open[pid], hidden = g.hidden[pid];
  if (!hand || g.status !== "playing") return "Ongeldige actie.";
  if (g.setup) {
    if (g.ready.includes(pid)) return "Wacht op de anderen.";
    if (a.type === "swap") {
      const i = hand.findIndex(c => c.id === a.cardId), j = open.findIndex(c => c.id === a.openId);
      if (i < 0 || j < 0) return "Kies een handkaart en een open kaart.";
      [hand[i],open[j]] = [open[j],hand[i]];
    } else if (a.type === "ready") {
      g.ready.push(pid);
      g.setup = g.ready.length < g.order.length;
      g.turnStart = now;
    } else return "Geef eerst aan dat je klaar bent.";
    return null;
  }
  if (g.order[g.turn] !== pid) return "Je bent niet aan de beurt.";
  let again = false;
  const take = () => {
    hand.push(...g.pile);
    g.last = { pid, taken:g.pile.length };
    g.pile = [];
    g.top = null;
  };
  if (a.type === "draw" && g.pile.length && (hand.length || open.length)) {
    take();
  } else if (a.type === "play") {
    const source = hand.length ? hand : open.length ? open : hidden;
    const blind = source === hidden;
    const i = blind ? a.slot : source.findIndex(c => c.id === a.cardId);
    if (!Number.isInteger(i) || i < 0 || i >= source.length) return "Ongeldige kaart.";
    const card = source[i], legal = palaceAllowed(g,card);
    if (!blind && !legal) return "Die kaart mag nu niet.";
    const group = [card];
    if (!blind && a.group) group.push(...source.filter(c => c !== card && c.r === card.r));
    for (const c of group) source.splice(source.indexOf(c),1);
    g.pile.push(...group);
    if (!legal) {
      take();
      g.last.failed = card;
    } else {
      g.top = card;
      again = card.r === "10" || (g.pile.length >= 4 && g.pile.slice(-4).every(c => c.r === card.r));
      if (again) { g.pile = []; g.top = null; }
      g.last = { pid, card, amount:group.length, burned:again };
      while (hand.length < 3 && g.deck.length) hand.push(g.deck.pop());
      if (!hand.length && !open.length && !hidden.length) {
        g.winner = pid; g.winners = [pid]; g.status = "done";
        return null;
      }
    }
  } else return "Ongeldige actie.";
  if (!again) g.turn = (g.turn + 1) % g.order.length;
  g.turnStart = now;
  return null;
}
function palaceView(g,pid,now) {
  const hand = g.hands[pid], open = g.open[pid], turn = g.order[g.turn];
  const source = hand.length ? hand : open;
  return { type:g.type, palace:true, status:g.status, setup:g.setup, ready:g.ready, hand, open,
    hidden:g.hidden[pid].length, turn, top:g.top, winner:g.winner, last:g.last, now,
    deck:g.deck.length, pile:g.pile.length,
    order:g.order.map(id => ({ id, count:g.hands[id].length, open:g.open[id], hidden:g.hidden[id].length })),
    playable:!g.setup && turn === pid && g.status === "playing" ? source.filter(c => palaceAllowed(g,c)).map(c => c.id) : [] };
}
function palaceBot(g,now) {
  if (g.setup) {
    const bot = g.order.find(id => !g.ready.includes(id));
    return bot ? palaceAct(g,bot,{type:"ready"},now) : null;
  }
  const pid = g.order[g.turn], p = palaceView(g,pid,now);
  if (!p.hand.length && !p.open.length) return palaceAct(g,pid,{type:"play",slot:0},now);
  const options = (p.hand.length ? p.hand : p.open).filter(c => palaceAllowed(g,c));
  const score = c => ["2","10"].includes(c.r) ? 15 : ranks.indexOf(c.r);
  options.sort((a,b) => score(a)-score(b));
  const card = Math.random() < .85 ? options[0] : options[Math.floor(Math.random() * options.length)];
  return palaceAct(g,pid,card ? { type:"play",cardId:card.id } : { type:"draw" },now);
}
