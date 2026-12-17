// Guess the Imposter engine. Pure logic, shared by the Netlify function and the local mock (same shape as ocho-engine.mjs).
// Phases (g.status): words -> discuss -> vote -> result -> (guess -> approve -> verdict)? -> discuss ... -> done
export const WORDS_MS = 60000, TURN_MS = 30000, VOTE_MS = 90000, GUESS_MS = 45000, APPROVE_MS = 30000, RESULT_MS = 9000, VERDICT_MS = 6000;
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clean = s => String(s ?? "").trim().replace(/\s+/g, " ").slice(0, 24);
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

// Used when somebody runs out of time in the word phase: [word, hint]
const AUTO = [["Pizza","Italië"],["Olifant","Dierentuin"],["Gitaar","Snaren"],["Strand","Zand"],["Vulkaan","Lava"],["Fiets","Wielen"],["Pannenkoek","Stroop"],["Robot","Metaal"],["Bibliotheek","Boeken"],["Sneeuwpop","Winter"],["Piraat","Schip"],["Voetbal","Doelpunt"],["Regenboog","Kleuren"],["Kasteel","Koning"],["Camera","Foto"],["Spin","Web"],["Raket","Ruimte"],["Bioscoop","Popcorn"],["Tandarts","Tanden"],["Verjaardag","Taart"]];

// At least 1 more regular player than imposters, and never fewer than 3 players: 1 imposter = 3+, 2 = 5+, 3 = 7+.
export const minPlayers = imps => Math.max(3, 2 * imps + 1);
export const startError = (n, imps) => (n < minPlayers(imps) ? `Minimaal ${minPlayers(imps)} spelers${imps > 1 ? ` voor ${imps} imposters` : ""}.` : null);

// opts: { imposters: 1-3, anon: true|false }
export function createGame(ids, opts, now) {
  const want = Math.min(3, Math.max(1, parseInt(opts?.imposters) || 1)), k = Math.max(1, Math.min(want, Math.floor((ids.length - 1) / 2)));
  const g = { type: "imposter", order: [...ids], imps: shuffle([...ids]).slice(0, k), anon: opts?.anon !== false, alive: [...ids], words: {}, secret: null, hint: null, secretBy: null, round: 0, speak: [], si: 0, votes: {}, res: null, guesser: null, guess: null, apv: {}, verdict: null, side: null, winners: null, winner: null };
  phase(g, "words", WORDS_MS, now);
  return g;
}

// ms = 0 means "no timer": the phase waits until somebody acts (deadline far in the future).
const phase = (g, status, ms, now) => { g.status = status; g.span = ms; g.turnStart = now; g.deadline = ms ? now + ms : Number.MAX_SAFE_INTEGER; };
const isImp = (g, id) => g.imps.includes(id);
const aliveImps = g => g.alive.filter(id => isImp(g, id));
const aliveRegs = g => g.alive.filter(id => !isImp(g, id));
// Everybody votes on the imposter's guess except the guesser: voted-out players and other imposters included.
const apvVoters = g => g.order.filter(id => id !== g.guesser);

// Everybody who has not typed anything gets a random word. The secret word is picked from the REGULAR players' words only
// (never an imposter's word, not even one that is spelled the same), and the imposters get the hint that goes with it.
function pickWord(g, now) {
  for (const id of g.order) if (!g.words[id]) { const [word, hint] = AUTO[rnd(AUTO.length)]; g.words[id] = { word, hint, auto: true }; }
  const bad = g.imps.map(id => g.words[id].word);
  let pool = g.order.filter(id => !isImp(g, id) && !bad.some(w => same(w, g.words[id].word)));
  if (!pool.length) pool = g.order.filter(id => !isImp(g, id));
  g.secretBy = pool[rnd(pool.length)];
  g.secret = g.words[g.secretBy].word; g.hint = g.words[g.secretBy].hint;
  startRound(g, now);
}
function startRound(g, now) {
  g.round++; g.speak = shuffle([...g.alive]); g.si = 0; g.votes = {}; g.res = null;
  phase(g, "discuss", 0, now);
}
function nextSpeaker(g, now) {
  if (++g.si >= g.speak.length) { g.votes = {}; phase(g, "vote", VOTE_MS, now); } else phase(g, "discuss", 0, now);
}

function resolveVote(g, now) {
  const A = g.alive.length, n = Object.keys(g.votes).length, tally = {};
  for (const t of Object.values(g.votes)) tally[t] = (tally[t] || 0) + 1;
  let elim = null, why = "";
  if (n * 2 < A) why = "low"; // fewer than 50% of the alive players voted: nobody goes
  else {
    const max = Math.max(0, ...Object.values(tally)), top = Object.keys(tally).filter(t => tally[t] === max);
    if (top.length === 1) elim = top[0]; else why = "tie";
  }
  g.res = { elim, elimImp: elim ? isImp(g, elim) : false, why, tally, votes: { ...g.votes }, n, of: A };
  if (elim) g.alive = g.alive.filter(id => id !== elim);
  phase(g, "result", RESULT_MS, now);
}
function afterResult(g, now) {
  const e = g.res?.elim;
  if (e && isImp(g, e)) { g.guesser = e; g.guess = null; return phase(g, "guess", GUESS_MS, now); } // a voted-out imposter may guess the word
  nextOrEnd(g, now);
}
function nextOrEnd(g, now) {
  const imps = aliveImps(g).length, regs = aliveRegs(g).length;
  if (!imps) return finish(g, "players", now);
  if (regs <= imps) return finish(g, "imposters", now);
  startRound(g, now);
}
// Players win: the regular players still in the game (voted-out regulars get no win).
// Imposters win: the imposters still in the game, plus the imposter who guessed the word right.
function finish(g, side, now) {
  g.side = side;
  g.winners = side === "players" ? aliveRegs(g) : [...new Set([...(g.verdict?.ok ? [g.guesser] : []), ...aliveImps(g)])];
  g.winner = g.winners[0] || null;
  phase(g, "done", 1, now);
}
function resolveApprove(g, now) {
  const vs = apvVoters(g), yes = vs.filter(id => g.apv[id] === true).length;
  g.verdict = { ok: yes * 2 > vs.length, yes, no: vs.length - yes, of: vs.length };
  phase(g, "verdict", VERDICT_MS, now);
}

export function act(g, pid, a, now) {
  if (!g.order.includes(pid)) return "Je doet niet mee aan dit spel.";
  switch (a.type) {
    case "submit": {
      if (g.status !== "words") return "De inzendtijd is voorbij.";
      if (g.words[pid]) return "Je hebt al iets ingestuurd.";
      const word = clean(a.word), hint = clean(a.hint);
      if (!word || !hint) return "Vul het woord en de hint in.";
      g.words[pid] = { word, hint };
      if (g.order.every(id => g.words[id])) pickWord(g, now);
      return null;
    }
    case "said":
      if (g.status !== "discuss" || g.speak[g.si] !== pid) return "Je bent niet aan de beurt.";
      nextSpeaker(g, now); return null;
    case "vote": {
      if (g.status !== "vote") return "De stemming is gesloten.";
      if (!g.alive.includes(pid)) return "Je ligt eruit.";
      if (g.votes[pid]) return "Je hebt al gestemd.";
      if (a.target === pid) return "Je kunt niet op jezelf stemmen.";
      if (!g.alive.includes(a.target)) return "Kies een speler die nog meedoet.";
      g.votes[pid] = a.target;
      if (Object.keys(g.votes).length === g.alive.length) resolveVote(g, now);
      return null;
    }
    case "guess": {
      if (g.status !== "guess" || g.guesser !== pid) return "Jij mag nu niet raden.";
      const w = clean(a.word); if (!w) return "Vul je antwoord in.";
      g.guess = w; g.apv = {}; phase(g, "approve", APPROVE_MS, now);
      return null;
    }
    case "approve": {
      if (g.status !== "approve") return "Er valt niets te stemmen.";
      if (pid === g.guesser) return "Je mag niet op je eigen antwoord stemmen.";
      if (g.apv[pid] !== undefined) return "Je hebt al gestemd.";
      g.apv[pid] = !!a.yes;
      if (apvVoters(g).every(id => g.apv[id] !== undefined)) resolveApprove(g, now);
      return null;
    }
  }
  return "Ongeldige actie.";
}

// Called on every poll: moves on whatever phase ran out of time. Returns true if the game changed.
export function tick(g, now) {
  let ch = false;
  for (let i = 0; i < 4 && g.status !== "done" && now > g.deadline; i++) {
    ch = true;
    switch (g.status) {
      case "words": pickWord(g, now); break;
      case "discuss": nextSpeaker(g, now); break;
      case "vote": resolveVote(g, now); break;
      case "result": afterResult(g, now); break;
      case "guess": g.guess = ""; g.verdict = { ok: false, yes: 0, no: 0, of: 0, timeout: true }; phase(g, "verdict", VERDICT_MS, now); break;
      case "approve": resolveApprove(g, now); break;
      case "verdict": g.verdict.ok ? finish(g, "imposters", now) : nextOrEnd(g, now); break;
    }
  }
  return ch;
}

// What one player is allowed to see. Roles/words are only visible to their owner until the game is over; votes only show who voted, not for whom.
export function viewFor(g, pid, now) {
  const imp = isImp(g, pid), st = g.status, started = st !== "words";
  const done = id => (st === "words" ? !!g.words[id] : st === "vote" ? !!g.votes[id] : st === "approve" ? g.apv[id] !== undefined : false);
  const v = {
    type: "imposter", status: st, round: g.round, anon: g.anon, nImps: g.imps.length, deadline: g.deadline, span: g.span, now,
    order: g.order.map(id => ({ id, alive: g.alive.includes(id), done: done(id) })),
    alive: g.alive.includes(pid), submitted: !!g.words[pid],
    me: started ? (imp ? { role: "imposter", hint: g.hint } : { role: "regular", word: g.secret }) : null,
  };
  if (st === "discuss") { v.speak = g.speak; v.turn = g.speak[g.si]; v.si = g.si; }
  if (st === "vote") v.myVote = g.votes[pid] || null;
  if (st === "result") v.res = { elim: g.res.elim, elimImp: g.res.elimImp, why: g.res.why, tally: g.res.tally, votes: g.anon ? null : g.res.votes, n: g.res.n, of: g.res.of };
  if (st === "guess" || st === "approve" || st === "verdict") { v.guesser = g.guesser; if (st !== "guess") v.guess = g.guess; }
  if (st === "approve") v.canApprove = pid !== g.guesser && g.apv[pid] === undefined;
  if (st === "verdict") v.verdict = g.verdict;
  if (st === "done") { v.side = g.side; v.winners = g.winners; v.winner = g.winner; v.imps = g.imps; v.secret = g.secret; v.guesser = g.guesser; v.verdict = g.verdict; }
  return v;
}

// Bots for the local preview mock: they submit, speak, vote, guess and approve by themselves (one small step per poll, with a short delay).
export function botStep(g, bots, now) {
  for (const b of bots) {
    if (!g.order.includes(b) || g.status === "done") continue;
    const wait = now - g.turnStart;
    if (g.status === "words" && !g.words[b]) { const [w, h] = AUTO[rnd(AUTO.length)]; act(g, b, { type: "submit", word: w, hint: h }, now); }
    else if (g.status === "discuss" && g.speak[g.si] === b && wait > 1500) act(g, b, { type: "said" }, now);
    else if (g.status === "vote" && g.alive.includes(b) && !g.votes[b] && wait > 2000) { const t = g.alive.filter(x => x !== b); act(g, b, { type: "vote", target: t[rnd(t.length)] }, now); }
    else if (g.status === "guess" && g.guesser === b && wait > 2000) act(g, b, { type: "guess", word: AUTO[rnd(AUTO.length)][0] }, now);
    else if (g.status === "approve" && wait > 1500 && b !== g.guesser && g.apv[b] === undefined) act(g, b, { type: "approve", yes: Math.random() < .5 }, now);
  }
}