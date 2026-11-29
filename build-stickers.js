// Copies Assets/General/Stickers -> stickers (+ stickers.json) and Assets/Games -> games.
// Folder names are matched case-insensitively, so "Games" vs "games" doesn't break the Linux build on Netlify.
const fs = require("fs"), path = require("path");
function find(...parts) {
  let cur = ".";
  for (const p of parts) {
    if (!fs.existsSync(cur)) return null;
    const hit = fs.readdirSync(cur).find(f => f.toLowerCase() === p.toLowerCase());
    if (!hit) return null;
    cur = path.join(cur, hit);
  }
  return cur;
}
const src = find("Assets", "General", "Stickers");
const out = "stickers";
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const files = src ? fs.readdirSync(src).filter(f => /\.(png|webp|gif|jpe?g)$/i.test(f)) : [];
files.forEach(f => fs.copyFileSync(path.join(src, f), path.join(out, f)));
fs.writeFileSync("stickers.json", JSON.stringify(files));
console.log(`stickers: ${files.length}`);

// Ocho card art: Assets/Games -> games
const gSrc = find("Assets", "Games");
fs.rmSync("games", { recursive: true, force: true });
if (gSrc) fs.cpSync(gSrc, "games", { recursive: true });