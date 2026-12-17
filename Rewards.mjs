// ============================ BIM BAM BAAP REWARDS ============================
// Add your own bonuses here. Each one is a line in REWARDS:
//   { cat: "drinking" | "smoking" | "sober", rarity: "common" | "rare" | "legendary", who: "player" | "all", text: "..." }
//   cat     = which category it belongs to (the host picks which categories are on when creating the game)
//   rarity  = how often it shows up (see RARITY_WEIGHT below)
//   who     = "player": the person who just said a word does it. "all": everyone does it.
// A bonus is only drawn from the categories switched on for that game. If a game has a category with no rewards yet, it just gets fewer bonuses.
// Shared by the Netlify function and the local mock (same folder as bimbam-engine.mjs).

export const BONUS_CHANCE = 0.15; // chance that a bonus pops up after a correct word (0.15 = about 1 in 7 turns)

// Rarer = lower number. A legendary is drawn 5 times for every 70 commons.
export const RARITY_WEIGHT = { common: 70, rare: 25, legendary: 5 };

export const REWARDS = [
  { cat: "theme", rarity: "common", who: "player", text: "Kies het thema voor de volgende speler." },
  { cat: "smoking", rarity: "common", who: "player", text: "Neem een flinke trek van de joint." },

  // ---- copy these, fill them in, and remove the "//" ----
  // { cat: "drinking", rarity: "common", who: "player", text: "..." },
  // { cat: "sober",    rarity: "common", who: "player", text: "..." },
  // { cat: "smoking",  rarity: "rare",   who: "all",    text: "..." },
  // { cat: "drinking", rarity: "legendary", who: "all", text: "..." },
];