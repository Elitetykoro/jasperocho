/* ================= GUESS THE IMPOSTER =================
   Table screen for the imposter game. renderGame() (ocho.js) hands over to renderImp() when the play state has type "imposter".
   Load order in index.html: core, lobby, create, ocho, imposter, boot. Uses (at call time): $, S, api, esc, avatar, nick, player, poll, applyPlay, confetti, renderGame, resetTable. */

const impShell = () => `<div class="gtop"><button class="round" id="iMin" aria-label="Minimaliseren">&#8249;</button><b>Wie is de imposter?</b></div>
<div id="imp"><div class="itm" id="iTm"><i class="ibar"></i><span class="isec"></span></div><div id="iMain"></div><div id="iLive"></div></div>`;

const chip = (id, cls = "", mark = "") => `<div class="ichip ${cls}">${avatar(player(id), 44)}<span>${esc(nick(id))}</span>${mark ? `<i class="mk">${mark}</i>` : ""}</div>`;
const chips = (ids, f) => `<div class="ichips">${ids.map(id => f(id)).join("")}</div>`;

// Your role card is hidden until you tap it, so people sitting next to you can't read it.
function roleCard(p) {
  if (!p.me) return "";
  const m = p.me, open = S.impShow;
  const body = !open ? `<small>Tik om je rol te zien</small><b>&bull;&bull;&bull;</b>`
    : m.role === "imposter" ? `<small>Jij bent de</small><b>IMPOSTER</b><span>Hint: <em>${esc(m.hint)}</em></span>`
    : `<small>Het geheime woord is</small><b>${esc(m.word)}</b>`;
  return `<button class="irole ${open ? m.role : ""}" data-show="1">${body}${open ? "<i>tik om te verbergen</i>" : ""}</button>`;
}

function liveHtml(p) {
  const st = p.status;
  if (st === "words") return `<div class="isub">${p.order.filter(o => o.done).length}/${p.order.length} ingestuurd</div>` + chips(p.order.map(o => o.id), id => chip(id, "", p.order.find(o => o.id === id).done ? "&#10003;" : ""));
  if (st === "discuss") return `<div class="isub">Spreekvolgorde</div>` + chips(p.speak, id => { const i = p.speak.indexOf(id); return chip(id, id === p.turn ? "cur" : "", i < p.si ? "&#10003;" : ""); });
  if (st === "vote") return `<div class="isub">Gestemd: ${p.order.filter(o => o.alive && o.done).length}/${p.order.filter(o => o.alive).length}</div>` + chips(p.order.filter(o => o.alive).map(o => o.id), id => chip(id, "", p.order.find(o => o.id === id).done ? "&#10003;" : ""));
  return "";
}

function mainHtml(p) {
  const me = S.me, st = p.status, out = !p.alive;
  const outNote = out && st !== "done" ? `<p class="isub">Je ligt eruit. Je kunt blijven kijken.</p>` : "";
  if (st === "words") {
    if (p.submitted) return `<div class="ititle">Woord ingestuurd &#10003;</div><p class="isub">Wachten op de anderen...</p>`;
    return `<div class="ititle">Vul een woord in</div><p class="isub">Kies een woord en een bijpassende hint. Iedereen doet mee, zodat de imposter geheim blijft.</p>
      <label class="il">Jouw woord<input id="iWord" maxlength="24" autocomplete="off" placeholder="Bijv. pizza"></label>
      <label class="il">Hint voor de imposter<input id="iHint" maxlength="24" autocomplete="off" placeholder="Bijv. Italië"></label>
      <button class="btn" id="iSubmit">Versturen</button>`;
  }
  if (st === "discuss") {
    const mine = p.turn === me;
    return `${roleCard(p)}<div class="ititle">Ronde ${p.round}</div>${outNote}
      ${mine ? `<p class="isub">Zeg hardop een woord dat bij het geheime woord past.</p><button class="btn big" id="iSay">Ik heb mijn woord gezegd</button>` : `<p class="isub"><b>${esc(nick(p.turn))}</b> noemt een woord...</p>`}`;
  }
  if (st === "vote") {
    if (out) return `<div class="ititle">Stemmen</div>${outNote}`;
    const others = p.order.filter(o => o.alive && o.id !== me);
    return `${roleCard(p)}<div class="ititle">Wie is de imposter?</div><p class="isub">${p.myVote ? `Je stemde op ${esc(nick(p.myVote))}. Wachten op the others...` : "Tik op een andere speler om te stemmen."}</p>
      <div class="ivote">${others.map(o => `<button class="${p.myVote === o.id ? "on" : ""}" data-vote="${o.id}" ${p.myVote ? "disabled" : ""}>${avatar(player(o.id), 48)}<span>${esc(nick(o.id))}</span></button>`).join("")}</div>`;
  }
  if (st === "result") {
    const r = p.res, who = r.elim ? esc(nick(r.elim)) : "";
    const head = r.elim ? `<div class="ititle">${who} ligt eruit</div><p class="isub">${r.elimImp ? `${who} was een <b>imposter</b>!` : `${who} was <b>niet</b> de imposter.`}</p>`
      : `<div class="ititle">Niemand ligt eruit</div><p class="isub">${r.why === "tie" ? "De stemmen zijn gelijk verdeeld." : `Te weinig stemmen (${r.n} van ${r.of} gestemd).`}</p>`;
    const ids = Object.keys(r.tally).sort((a, b) => r.tally[b] - r.tally[a]);
    const rows = ids.map(id => `<div class="irow">${avatar(player(id), 36)}<b>${esc(nick(id))}</b><span>${r.votes ? Object.keys(r.votes).filter(v => r.votes[v] === id).map(v => esc(nick(v))).join(", ") : ""}</span><em>${r.tally[id]}</em></div>`).join("");
    return `${head}<div class="itally">${rows || ""}</div>`;
  }
  if (st === "guess") {
    if (p.guesser === me) return `<div class="ititle">Je ligt eruit! Raad het woord</div><p class="isub">Als de anderen je antwoord goedkeuren, win je.</p>
      <label class="il">Jouw antwoord<input id="iGuess" maxlength="24" autocomplete="off"></label><button class="btn" id="iGuessGo">Antwoord versturen</button>`;
    return `<div class="ititle">${esc(nick(p.guesser))} raadt het woord</div><p class="isub">Dit was de imposter. Even wachten...</p>`;
  }
  if (st === "approve") {
    const mine = p.me?.role === "regular" && p.me.word;
    return `<div class="ititle">${esc(nick(p.guesser))} guessed:</div><div class="iguess">${esc(p.guess)}</div>
      ${p.canApprove ? `<p class="isub">${mine ? `Het woord was <b>${esc(mine)}</b>. ` : ""}Klopt het antwoord? Jullie bepalen of een bijna goed antwoord telt.</p><div class="iyn"><button class="btn" data-ap="1">Goed</button><button class="btn ghost" data-ap="0">Fout</button></div>` : `<p class="isub">${p.guesser === me ? "De anderen beoordelen je antwoord..." : "Wachten op de anderen..."}</p>`}`;
  }
  if (st === "verdict") {
    const v = p.verdict;
    return `<div class="ititle">${v.ok ? "Antwoord goedgekeurd" : v.timeout ? "Geen antwoord" : "Antwoord afgekeurd"}</div><p class="isub">${v.timeout ? "De tijd is om." : `${v.yes} correct, ${v.no} fout.`}</p>`;
  }
  if (st === "done") {
    const W = p.winners || [];
    return `<div class="ititle">${p.side === "players" ? "De spelers winnen!" : "De imposters winnen!"}</div>
      ${chips(W, id => chip(id, "win"))}
      <div class="isub">Het woord was <b>${esc(p.secret)}</b></div>
      <div class="isub">Imposter${p.imps.length > 1 ? "s" : ""}: <b>${p.imps.map(id => esc(nick(id))).join(", ")}</b></div>
      <button class="btn" id="iClose">Sluiten</button>`;
  }
  return "";
}

function renderImp() {
  const p = S.data.play;
  if (!$("#imp")) { resetTable(); $("#gBody").innerHTML = impShell(); S.impKey = null; }
  if (p.status === "done" && S.impDone !== p.gid) { S.impDone = p.gid; confetti(); }
  // pages with a text field are built once per phase so typing is never wiped by a poll
  const typing = (p.status === "words" && !p.submitted) || (p.status === "guess" && p.guesser === S.me);
  const key = [p.status, p.round, p.guesser || "", p.submitted, p.alive, S.impShow, p.myVote || "", p.turn || "", p.canApprove, p.verdict?.ok].join("|");
  if (!typing || S.impKey !== key) { S.impKey = key; $("#iMain").innerHTML = mainHtml(p); }
  $("#iLive").innerHTML = liveHtml(p);
  $("#iTm").hidden = p.status === "done" || p.status === "discuss"; // no timer while somebody is saying a word
}

function impAct(body) {
  const p = S.data?.play; if (!p || S.busy) return;
  S.busy = true;
  return api("imp/act", { gid: p.gid, ...body }).then(r => { S.busy = false; if (r.play) applyPlay(r.play); else poll(); });
}
$("#gBody").addEventListener("click", e => {
  const p = S.data?.play; if (!p || p.type !== "imposter") return;
  const t = id => e.target.closest(id);
  if (t("#iMin")) { S.gameHidden = true; return renderGame(); }
  if (t("[data-show]")) { S.impShow = !S.impShow; return renderImp(); }
  if (t("#iSubmit")) return impAct({ type: "submit", word: $("#iWord").value, hint: $("#iHint").value });
  if (t("#iSay")) return impAct({ type: "said" });
  if (t("[data-vote]")) return impAct({ type: "vote", target: t("[data-vote]").dataset.vote });
  if (t("#iGuessGo")) return impAct({ type: "guess", word: $("#iGuess").value });
  if (t("[data-ap]")) return impAct({ type: "approve", yes: t("[data-ap]").dataset.ap === "1" });
  if (t("#iClose")) api("imp/close", { gid: p.gid }).then(() => { S.gameHidden = false; poll(); });
});

/* phase timer bar (server time is authoritative; this only draws it) */
setInterval(() => {
  const p = S.data?.play;
  if (!p || p.type !== "imposter" || p.status === "done" || p.status === "discuss" || S.gameHidden) return;
  const rem = p.deadline - (p.now + Date.now() - S.polledAt), f = Math.max(0, Math.min(1, rem / p.span));
  const b = $("#iTm .ibar"), s = $("#iTm .isec");
  if (b) { b.style.width = f * 100 + "%"; b.style.background = `hsl(${Math.round(f * 125)} 75% 48%)`; }
  if (s) s.textContent = Math.max(0, Math.ceil(rem / 1000)) + "s";
  if (rem <= 0 && Date.now() - S.expPoll > 1500) { S.expPoll = Date.now(); poll(); }
}, 250);