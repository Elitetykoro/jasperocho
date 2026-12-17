// Bim Bam Baap engine. Pure logic, shared by the Netlify function and the local mock (same shape as imposter-engine.mjs).
// In-person game: the app only hands out a theme + starting letter, tracks whose turn it is and the timer, and throws in random bonuses.
// Phases (g.status): turn -> (bonus)? -> turn -> ... -> done. There is no natural end in "Onbeperkt"; the host can end the game at any time.
import { REWARDS, BONUS_CHANCE, RARITY_WEIGHT } from "./Rewards.mjs";

export const CATS = ["drinking", "smoking", "sober"];
export const SECS = [30, 60, 90], ROUNDS = [5, 10]; // rounds: 0 = endless. One round = every player has had one turn.
export const minPlayers = () => 2;
export const startError = n => (n < minPlayers() ? `Minimaal ${minPlayers()} spelers.` : null);

export const THEMES = ["Stad","Land","Dier","Fruit","Groente","Jongensnaam","Meisjesnaam","Merk","Automerk","Film","Serie","Liedje","Band of artiest","Beroemdheid","Eten","Drank","Cocktail","Snack","Fastfoodketen","Sport","Lichaamsdeel","Kledingstuk","Beroep","Gereedschap","Instrument","In de keuken","In de badkamer","In de slaapkamer","Op school","Op het strand","In de supermarkt","Wietsoort","Iets wat je kunt roken","Iets waar je high van wordt","Op een festival","Iets groens","Iets roods","Iets ronds","Iets kouds","Iets warms","Videospel","Spelpersonage","Superheld of schurk","Tekenfilm","Historisch persoon","Taal","Hoofdstad","Rivier of zee","Berg of eiland","Iets met wielen","Iets wat vliegt","Iets wat je met een lepel eet","Iets met een stekker","In de sportschool","Op een feest","Hoofddeksel","Vogel","Zeedier","Insect","Bloem of plant","Toetje","Pizzabeleg","In het ziekenhuis","In de tuin","Sociale media","Website","In een tas","Vakantieactiviteit"];

const LETTERS = "ABCDEFGHIJKLMNOPRSTW"; // start letters skip the nasty ones (Q U V X Y Z)
const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];
const MAX = Number.MAX_SAFE_INTEGER;
const phase = (g, status, ms, now) => { g.status = status; g.span = ms; g.turnStart = now; g.deadline = ms ? now + ms : MAX; };
export const cleanTheme = t => typeof t === "string" ? t.trim().replace(/\s+/g, " ").slice(0, 60) : "";
function newTheme(g) {
  return pick([...THEMES, ...(g.extra || [])].filter(t => t !== g.theme));
}

// opts: { secs: 30|60|90, cats: ["drinking","smoking","sober"] (any mix), turns: 5|10|0 (rounds, 0 = endless), host: playerId }. ids = turn order.
export function createGame(ids, opts, now) {
  const cats = CATS.filter(c => (opts?.cats || []).includes(c));
  const g = {
    type: "bimbam", order: [...ids], host: opts?.host && ids.includes(opts.host) ? opts.host : ids[0],
    secs: SECS.includes(+opts?.secs) ? +opts.secs : 60, cats: cats.length ? cats : ["sober"], rounds: ROUNDS.includes(+opts?.turns) ? +opts.turns : 0,
    round: 1, ti: 0, n: 0, theme: null, letter: pick([...LETTERS]), extra: opts?.extra || [], said: 0, bySaid: {}, fails: {}, bonuses: 0, bonus: null, last: null, ended: null,
  };
  g.theme = newTheme(g);
  phase(g, "turn", g.secs * 1000, now);
  return g;
}

function advance(g, now, theme) {
  g.n++; g.ti++;
  if (g.ti >= g.order.length) { g.ti = 0; g.round++; if (g.rounds && g.round > g.rounds) return finish(g, "rounds", now); }
  g.letter = null; g.theme = theme || newTheme(g); g.bonus = null;
  phase(g, "turn", g.secs * 1000, now);
}
function finish(g, why, now) { g.ended = why; g.bonus = null; phase(g, "done", 1, now); g.winner = null; g.winners = []; }

function rollBonus(g) {
  const pool = REWARDS.filter(r => r.cat === "theme" ? !(g.round === g.rounds && g.ti === g.order.length - 1) : g.cats.includes(r.cat));
  if (!pool.length || Math.random() >= BONUS_CHANCE) return null;
  const w = r => RARITY_WEIGHT[r.rarity] ?? RARITY_WEIGHT.common;
  let x = Math.random() * pool.reduce((t, r) => t + w(r), 0);
  for (const r of pool) if ((x -= w(r)) < 0) return r;
  return pool[pool.length - 1];
}

export function act(g, pid, a, now) {
  if (!g.order.includes(pid)) return "Je doet niet mee aan dit spel.";
  switch (a.type) {
    case "said": {
      if (g.status !== "turn" || g.order[g.ti] !== pid) return "Je bent niet aan de beurt.";
      g.said++; g.bySaid[pid] = (g.bySaid[pid] || 0) + 1; g.last = { pid };
      const r = rollBonus(g);
      if (r) { g.bonuses++; g.bonus = { cat: r.cat, rarity: r.rarity, who: r.who || "player", text: r.text, pid }; phase(g, "bonus", 0, now); }
      else advance(g, now);
      return null;
    }
    case "bonusDone":
      if (g.status !== "bonus") return "Er is nu geen bonus.";
      if (pid !== g.bonus.pid && pid !== g.host) return "Alleen de speler of spelleider kan dit sluiten.";
      if (g.bonus.cat === "theme") {
        if (pid !== g.bonus.pid) return "Alleen de winnaar mag kiezen.";
        const theme = cleanTheme(a.theme);
        if (!theme) return "Vul een thema in.";
        advance(g, now, theme);
      } else advance(g, now);
      return null;
    case "end":
      if (pid !== g.host) return "Alleen de spelleider kan het spel stoppen.";
      if (g.status === "done") return null;
      finish(g, "host", now); return null;
  }
  return "Ongeldige actie.";
}

// Out of time: new theme, the letter stays, the next player is up.
export function tick(g, now) {
  let ch = false;
  for (let i = 0; i < 4 && g.status === "turn" && now > g.deadline; i++) {
    ch = true;
    const pid = g.order[g.ti];
    g.fails[pid] = (g.fails[pid] || 0) + 1; g.last = { pid, timeout: true };
    advance(g, now);
  }
  return ch;
}

export function viewFor(g, pid, now) {
  const v = {
    type: "bimbam", status: g.status, round: g.round, rounds: g.rounds, secs: g.secs, cats: g.cats, n: g.n, now, deadline: g.deadline, span: g.span,
    order: g.order, turn: g.order[g.ti], theme: g.theme, letter: g.letter, last: g.last, isHost: pid === g.host, host: g.host,
  };
  if (g.status === "bonus") v.bonus = g.bonus;
  if (g.status === "done") { v.ended = g.ended; v.said = g.said; v.bonuses = g.bonuses; v.stats = g.order.map(id => ({ id, said: g.bySaid[id] || 0, fails: g.fails[id] || 0 })); }
  return v;
}

// Mock bots: say a word after a moment, and close their own bonuses.
export function botStep(g, bots, now) {
  const wait = now - g.turnStart;
  if (g.status === "turn" && bots.includes(g.order[g.ti]) && wait > 2500) act(g, g.order[g.ti], { type: "said" }, now);
  else if (g.status === "bonus" && bots.includes(g.bonus.pid) && wait > 2500) act(g, g.bonus.pid, { type: "bonusDone", theme: "Huisdieren" }, now);
}