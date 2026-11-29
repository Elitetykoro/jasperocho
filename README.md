# Plato remake

1. Edit `players.json` (id, real name, optional default nick). Ids must stay stable.
2. Drop sticker PNGs in `Assets/General/Stickers`.
3. `npm install`, then `npm run dev` (needs `npm i -g netlify-cli`).
4. Deploy: push to a repo and connect it to Netlify. Build settings come from `netlify.toml`.

Run with `npm run dev` (Netlify dev server), not Live Server: `/api` only exists there or on Netlify.

Data (chat, profiles, icons, games) lives in Netlify Blobs. The app polls every 2.5s.
Games are a placeholder: when a game fills up it auto-finishes with a random winner so you can see result cards and wins. Real games replace `maybeFinish` in `netlify/functions/api.mjs`.
