/* ================= GUESS THE IMPOSTER =================
   Table screen for the imposter game. renderGame() (ocho.js) hands over to renderImp() when the play state has type "imposter".
   Load order in index.html: core, lobby, create, ocho, imposter, boot. Uses (at call time): $, S, api, esc, avatar, nick, player, poll, applyPlay, confetti, renderGame, resetTable. */

const impShell = () => `<div class="gtop"><button class="round" id="iMin" aria-label="Minimize">&#8249;</button><b>Guess the Imposter</b></div>
<div id="imp"><div class="itm" id="iTm"><i class="ibar"></i><span class="isec"></span></div><div id="iMain"></div><div id="iLive"></div></div>`;

const chip = (id, cls = "", mark = "") => `<div class="ichip ${cls}">${avatar(player(id), 44)}<span>${esc(nick(id))}</span>${mark ? `<i class="mk">${mark}</i>` : ""}</div>`;
const chips = (ids, f) => `<div class="ichips">${ids.map(id => f(id)).join("")}</div>`;

// Your role card is hidden until you tap it, so people sitting next to you can't read it.
function roleCard(p) {
  if (!p.me) return "";
  const m = p.me, open = S.impShow;
  const body = !open ? `<small>Tap to see your role</small><b>&bull;&bull;&bull;</b>`
    : m.role === "imposter" ? `<small>You are the</small><b>IMPOSTER</b><span>Hint: <em>${esc(m.hint)}</em></span>`
    : `<small>The secret word is</small><b>${esc(m.word)}</b>`;
  return `<button class="irole ${open ? m.role : ""}" data-show="1">${body}${open ? "<i>tap to hide</i>" : ""}</button>`;
}

function liveHtml(p) {
  const st = p.status;
  if (st === "words") return `<div class="isub">${p.order.filter(o => o.done).length}/${p.order.length} submitted</div>` + chips(p.order.map(o => o.id), id => chip(id, "", p.order.find(o => o.id === id).done ? "&#10003;" : ""));
  if (st === "discuss") return `<div class="isub">Speaking order</div>` + chips(p.speak, id => { const i = p.speak.indexOf(id); return chip(id, id === p.turn ? "cur" : "", i < p.si ? "&#10003;" : ""); });
  if (st === "vote") return `<div class="isub">Voted: ${p.order.filter(o => o.alive && o.done).length}/${p.order.filter(o => o.alive).length}</div>` + chips(p.order.filter(o => o.alive).map(o => o.id), id => chip(id, "", p.order.find(o => o.id === id).done ? "&#10003;" : ""));
  return "";
}

function mainHtml(p) {
  const me = S.me, st = p.status, out = !p.alive;
  const outNote = out && st !== "done" ? `<p class="isub">You are out. You can keep watching.</p>` : "";
  if (st === "words") {
    if (p.submitted) return `<div class="ititle">Word submitted &#10003;</div><p class="isub">Waiting for the others...</p>`;
    return `<div class="ititle">Type a word</div><p class="isub">Any word you like, and a hint that points at it. Everybody types one, so nobody can tell who the imposter is.</p>
      <label class="il">Your word<input id="iWord" maxlength="24" autocomplete="off" placeholder="e.g. Pizza"></label>
      <label class="il">Hint for the imposter<input id="iHint" maxlength="24" autocomplete="off" placeholder="e.g. Italy"></label>
      <button class="btn" id="iSubmit">Submit</button>`;
  }
  if (st === "discuss") {
    const mine = p.turn === me;
    return `${roleCard(p)}<div class="ititle">Round ${p.round}</div>${outNote}
      ${mine ? `<p class="isub">Say a word out loud that you connect with the secret word.</p><button class="btn big" id="iSay">I said my word</button>` : `<p class="isub"><b>${esc(nick(p.turn))}</b> is saying a word...</p>`}`;
  }
  if (st === "vote") {
    if (out) return `<div class="ititle">Voting</div>${outNote}`;
    const others = p.order.filter(o => o.alive && o.id !== me);
    return `${roleCard(p)}<div class="ititle">Who is the imposter?</div><p class="isub">${p.myVote ? `You voted for ${esc(nick(p.myVote))}. Waiting for the others...` : "Tap a player to vote. You can't vote for yourself."}</p>
      <div class="ivote">${others.map(o => `<button class="${p.myVote === o.id ? "on" : ""}" data-vote="${o.id}" ${p.myVote ? "disabled" : ""}>${avatar(player(o.id), 48)}<span>${esc(nick(o.id))}</span></button>`).join("")}</div>`;
  }
  if (st === "result") {
    const r = p.res, who = r.elim ? esc(nick(r.elim)) : "";
    const head = r.elim ? `<div class="ititle">${who} is out</div><p class="isub">${r.elimImp ? `${who} was an <b>imposter</b>!` : `${who} was <b>not</b> the imposter.`}</p>`
      : `<div class="ititle">Nobody is out</div><p class="isub">${r.why === "tie" ? "The vote was tied." : `Not enough votes (${r.n} of ${r.of} voted).`}</p>`;
    const ids = Object.keys(r.tally).sort((a, b) => r.tally[b] - r.tally[a]);
    const rows = ids.map(id => `<div class="irow">${avatar(player(id), 36)}<b>${esc(nick(id))}</b><span>${r.votes ? Object.keys(r.votes).filter(v => r.votes[v] === id).map(v => esc(nick(v))).join(", ") : ""}</span><em>${r.tally[id]}</em></div>`).join("");
    return `${head}<div class="itally">${rows || ""}</div>`;
  }
  if (st === "guess") {
    if (p.guesser === me) return `<div class="ititle">You're out! Guess the word</div><p class="isub">If the others agree it's right, you win.</p>
      <label class="il">Your guess<input id="iGuess" maxlength="24" autocomplete="off"></label><button class="btn" id="iGuessGo">Submit guess</button>`;
    return `<div class="ititle">${esc(nick(p.guesser))} is guessing the word</div><p class="isub">They were the imposter. Waiting...</p>`;
  }
  if (st === "approve") {
    const mine = p.me?.role === "regular" && p.me.word;
    return `<div class="ititle">${esc(nick(p.guesser))} guessed:</div><div class="iguess">${esc(p.guess)}</div>
      ${p.canApprove ? `<p class="isub">${mine ? `The word was <b>${esc(mine)}</b>. ` : ""}Is the guess correct? (Close words and spelling mistakes are up to you.)</p><div class="iyn"><button class="btn" data-ap="1">Correct</button><button class="btn ghost" data-ap="0">Wrong</button></div>` : `<p class="isub">${p.guesser === me ? "Everyone is deciding if your guess is right..." : "Waiting for the others..."}</p>`}`;
  }
  if (st === "verdict") {
    const v = p.verdict;
    return `<div class="ititle">${v.ok ? "Guess accepted" : v.timeout ? "No guess" : "Guess rejected"}</div><p class="isub">${v.timeout ? "Time ran out." : `${v.yes} correct, ${v.no} wrong.`}</p>`;
  }
  if (st === "done") {
    const W = p.winners || [];
    return `<div class="ititle">${p.side === "players" ? "The players win!" : "The imposters win!"}</div>
      ${chips(W, id => chip(id, "win"))}
      <div class="isub">The word was <b>${esc(p.secret)}</b></div>
      <div class="isub">Imposter${p.imps.length > 1 ? "s" : ""}: <b>${p.imps.map(id => esc(nick(id))).join(", ")}</b></div>
      <button class="btn" id="iClose">Close</button>`;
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