/* The League page: make or join a group, predict scores, see the table. Points come from league.js. */
(function () {
  const $ = i => document.getElementById(i), sum = a => a.reduce((s, v) => s + v, 0), when = d => new Date(d).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  let X, box, L = null, B = null, M = [], P = new Map(), id = null, gw = null, msg = "", busy = false, timers = {}, state = {}, opened = false, adding = false, tick = null, notes = {};
  const keepCode = c => { try { c ? localStorage.setItem("fpl-join", c) : localStorage.removeItem("fpl-join"); } catch (e) {} }, invited = () => { try { return localStorage.getItem("fpl-join") || ""; } catch (e) { return ""; } };
  const started = m => m.hs !== undefined || Date.parse(m.ko) <= Date.now(), rpc = (n, a) => window.Store.rpc(n, a), pl = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const R = window.League.RULES, rules = () => `<div class="rules"><b>${R.result}</b><span>Right result: home win, draw or away win</span><b>${R.goals}</b><span>Each side whose number of goals you get right</span><b>${R.exact}</b><span>Extra for the exact score</span><b>${R.scorer}</b><span>Your chosen player scores</span><b>×2</b><span>Double points on one match each gameweek</span></div>`;

  function intro(inner) { box.innerHTML = `<div class="stand"><div class="wrap hero"><div class="say"><h2>Predict the scores with friends</h2><p>Make a private league, call every match, and climb the table each gameweek. It's free, with no money involved.</p>${inner}</div><div class="panel"><h3>How points work</h3>${rules()}<p class="note">Picks lock at kick-off. Nobody sees yours before then.</p></div></div></div>`; }
  function forms() {
    const c = invited(), first = (state.who && state.who.name && !state.who.name.includes("@") ? state.who.name.split(" ")[0] : "").slice(0, 20);
    return `<div class="join"><form class="panel" id="lg-join"><h3>Join a league</h3><div><label for="lg-code">Invite code</label><input id="lg-code" autocomplete="off" maxlength="12" required value="${X.esc(c)}"></div><div><label for="lg-n1">Your name in the league</label><input id="lg-n1" maxlength="20" autocomplete="nickname" required value="${X.esc(first)}"></div><button>Join league</button></form>
<form class="panel" id="lg-make"><h3>Start a league</h3><div><label for="lg-name">League name</label><input id="lg-name" maxlength="40" autocomplete="off" required></div><div><label for="lg-n2">Your name in the league</label><input id="lg-n2" maxlength="20" autocomplete="nickname" required value="${X.esc(first)}"></div><button>Create league</button></form></div>`;
  }

  /* For someone who is already in a league: start another, or join one with a code. */
  function another() {
    box.innerHTML = `<div class="stand"><div class="wrap"><div class="row head"><div><h2>${invited() ? "You've been invited to a league" : "Start or join another league"}</h2><p>Your score predictions count in every league you're in, so you only make them once.</p></div><button type="button" id="lg-skip">Back to ${X.esc((L.find(l => l.id === id) || L[0]).name)}</button></div></div></div><div class="wrap"><p class="err" id="lg-msg" role="alert">${X.esc(msg)}</p>${forms()}</div>`;
    $("lg-skip").onclick = () => { keepCode(""); adding = false; msg = ""; draw(); }; wireForms();
  }

  /* ---------- drawing ---------- */
  function draw() {
    if (!box || !opened) return;
    if (!state.canSignIn && !state.who) return intro(`<p>${state.ready ? "Leagues need an account, and sign-in isn't available on this copy of the site." : "Loading…"}</p>`);
    if (state.mode !== "account") { intro(`${invited() ? `<p><b>You've been invited to a league.</b> Sign in to join it.</p>` : ""}<p><button type="button" id="lg-in">Sign in to play</button></p>`); $("lg-in").onclick = () => $("signin").click(); return; }
    if (!L) return intro(`<p role="status">${X.esc(msg || "Loading your leagues…")}</p>`);
    if (!L.length || adding || invited()) {
      if ($("lg-make") && !!$("lg-skip") === !!L.length) return tell(msg);      // already on screen, maybe half filled in
      if (L.length) return another(); intro(""); box.insertAdjacentHTML("beforeend", `<div class="wrap"><p class="err" id="lg-msg" role="alert">${X.esc(msg)}</p>${forms()}</div>`); return wireForms();
    }
    if (!B || !M.length) return intro(`<p role="status">${X.esc(msg || "Loading the league…")}</p>`);
    board();
  }
  const pickOf = (x, m) => x.picks.find(p => p.m === m.id), short = s => s === null || s === undefined ? "" : X.by.get(s) ? X.by.get(s).name : "a player";
  function pointsLine(p, m, one) { const r = window.League.points(p, m, one); if (!r) return ""; return `<span class="pts ${r.pts ? "" : "zero"}">${pl(r.pts, "point")}</span> ${r.late ? "Saved after kick-off" : r.parts.map(x => x[0]).join(", ") || "No points"}${r.banker && r.pts ? ", doubled" : ""}`; }

  function card(m) {
    const p = P.get(m.id), lock = started(m), f = X.D.matches.find(x => x.gw === m.gw && x.h === m.h && x.a === m.a), club = t => (X.D.teams.find(x => x.short === t) || { name: t }).name, v = k => p && p[k] !== null && p[k] !== undefined ? p[k] : "?", others = B.members.filter(x => !x.me);
    const step = (k, n) => lock ? "" : `<div class="step"><button type="button" data-k="${k}" data-d="-1" aria-label="${X.esc(n)}, one goal fewer">−</button><output class="${v(k) === "?" ? "none" : ""}">${v(k)}</output><button type="button" data-k="${k}" data-d="1" aria-label="${X.esc(n)}, one goal more">+</button></div>`;
    const list = t => X.D.players.filter(q => q.team === t && q.pos !== "GKP" && (q.st !== "u" || (p && p.s === q.id))).sort((a, b) => b.xg - a.xg).slice(0, 18).map(q => `<option value="${q.id}" ${p && p.s === q.id ? "selected" : ""}>${X.esc(q.name)}`).join("");
    const mid = lock ? (m.hs !== undefined ? `${m.hs} – ${m.as}` : "Kicked off") : "v";
    let low = "";
    if (lock) {
      const mine = B.members.find(x => x.me), one = q => !!q.b && first(q, m);
      low = `<div class="foot"><span>${p ? `You said ${p.h} – ${p.a}${p.s ? `, ${X.esc(short(p.s))} to score` : ""}${p.b ? ", double points" : ""}` : "You didn't pick this one"}</span></div>${p && m.hs !== undefined ? `<p>${pointsLine(p, m, P.get(m.id).b)}</p>` : ""}${mine && p && !pickOf(mine, m) && Date.parse(m.ko) < Date.parse(B.made) ? `<p class="note">Played before this league started, so it doesn't count here.</p>` : ""}
<details><summary>Everyone's picks</summary>${others.map(x => { const q = pickOf(x, m); return `<div class="li"><div><strong>${X.esc(x.nick)}</strong><small>${q ? `${q.h} – ${q.a}${q.s ? `, ${X.esc(short(q.s))}` : ""}${q.b ? ", double" : ""}` : "No pick"}</small></div><div>${q ? pointsLine(q, m, one(q)).split("</span>")[0] + (m.hs !== undefined ? "</span>" : "") : ""}</div></div>`; }).join("") || "<p>Nobody else has joined yet.</p>"}</details>`;
    } else {
      const n = others.filter(x => x.next.includes(m.id)).length;
      low = `<div class="extra"><div><label for="s${m.id}">Player to score</label><select id="s${m.id}" data-s><option value="">Nobody chosen<optgroup label="${X.esc(club(m.h))}">${list(m.h)}</optgroup><optgroup label="${X.esc(club(m.a))}">${list(m.a)}</optgroup></select></div><button type="button" class="q" data-b aria-pressed="${!!(p && p.b)}">Double points</button></div>
<div class="foot"><span data-note>${X.esc(notes[m.id] || (p && p.t ? "Saved" : "Not picked yet"))}</span><span>${n ? `${pl(n, "friend")} picked` : ""}</span></div>`;
    }
    return `<div class="mt pk" data-m="${m.id}"><p class="when"><span>${when(m.ko)}</span><span>${f && !lock ? `Our model: ${f.hg.toFixed(1)} – ${f.ag.toFixed(1)}` : lock ? (m.done ? "Full time" : "In play") : ""}</span></p><div class="g"><div>${X.shirt(m.h)}${X.esc(club(m.h))}${step("h", club(m.h))}</div><b>${mid}</b><div>${X.shirt(m.a)}${X.esc(club(m.a))}${step("a", club(m.a))}</div></div>${low}</div>`;
  }
  const first = (q, m) => { const x = B.members.find(y => y.picks.includes(q)); return !x || !x.picks.some(o => o !== q && o.b && (M.find(z => z.id === o.m) || {}).gw === m.gw && Date.parse(M.find(z => z.id === o.m).ko) < Date.parse(m.ko)); };

  function board() {
    const weeks = [...new Set(M.map(m => m.gw))].sort((a, b) => a - b), T = window.League.table(B.members, M, Math.max(0, ...M.filter(m => m.hs !== undefined).map(m => m.gw)) || 38), list = M.filter(m => m.gw === gw).sort((a, b) => Date.parse(a.ko) - Date.parse(b.ko)), left = list.filter(m => !started(m)), done = left.filter(m => P.has(m.id)).length, played = weeks.filter(w => T.some(r => r.gws[w] !== undefined)), url = `${location.origin}${location.pathname}?join=${B.code}`;
    const place = r => r.moved > 0 ? `<span class="up" title="Up ${r.moved}">▲${r.moved}</span>` : r.moved < 0 ? `<span class="down" title="Down ${-r.moved}">▼${-r.moved}</span>` : "";
    box.innerHTML = `<div class="stand"><div class="wrap"><div class="row head"><div><h2>${X.esc(B.name)}</h2><p>${pl(B.members.length, "player")}. Invite code <b>${X.esc(B.code)}</b></p></div><button type="button" id="lg-more">Start or join a league</button><button type="button" id="lg-invite">Copy invite link</button></div>${L.length > 1 ? `<div class="scroll weeks" id="lg-list" role="group" aria-label="Your leagues">${L.map(l => `<button type="button" data-l="${l.id}" aria-pressed="${l.id === id}"><b>${X.esc(l.name)}</b><small>${pl(l.id === B.id ? B.members.length : l.members, "player")}</small></button>`).join("")}</div>` : ""}<p class="err" id="lg-msg" role="status">${X.esc(msg)}</p></div></div>
<div class="wrap lgrid"><div><div class="row head"><div class="gwnav"><button type="button" class="q" id="lg-prev" aria-label="Previous gameweek" ${gw === weeks[0] ? "disabled" : ""}>‹</button><b>Gameweek ${gw}</b><button type="button" class="q" id="lg-next" aria-label="Next gameweek" ${gw === weeks[weeks.length - 1] ? "disabled" : ""}>›</button></div><p id="lg-count">${left.length ? `${done} of ${left.length} open matches picked` : "All matches have kicked off"}</p></div><div class="cards" id="lg-cards">${list.map(card).join("")}</div></div>
<div class="side"><div class="panel lt"><h3>Table</h3><div class="scroll"><table class="board"><thead><tr><th class="name">Player</th><th>GW${gw}</th><th>Exact</th><th>Total</th></tr></thead><tbody>${T.map(r => `<tr class="${r.me ? "me" : ""}"><td class="name">${r.rank}. <b>${X.esc(r.nick)}</b> ${place(r)}</td><td>${r.gws[gw] === undefined ? "" : r.gws[gw]}</td><td>${r.exact}</td><td class="tot">${r.total}</td></tr>`).join("")}</tbody></table></div>${sum(T.map(r => r.total)) ? "" : `<p class="note">Points start with the first match after the league was made.</p>`}
${played.length ? `<details><summary>Points each gameweek</summary><div class="scroll"><table class="board"><thead><tr><th class="name">Player</th>${played.map(w => `<th>GW${w}</th>`).join("")}</tr></thead><tbody>${T.map(r => `<tr><td class="name">${X.esc(r.nick)}</td>${played.map(w => `<td>${r.gws[w] === undefined ? "" : r.gws[w]}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>` : ""}</div>
<details class="panel"><summary>How points work</summary>${rules()}<p class="note">Picks save by themselves and lock at kick-off. Your friends see them after that.</p></details>
<details class="panel"><summary>League settings</summary>${B.owner ? B.members.filter(x => !x.me).map(x => `<div class="li"><div><strong>${X.esc(x.nick)}</strong></div><button type="button" class="q" data-out="${X.esc(x.id)}">Remove</button></div>`).join("") : ""}<div class="row"><button type="button" class="q" id="lg-leave">Leave this league</button></div></details></div></div>`;
    wire(url, weeks);
  }

  /* ---------- actions ---------- */
  const tell = t => { msg = t; const e = $("lg-msg"); if (e) e.textContent = t; };
  const sure = (b, words, fn) => { if (b.dataset.sure) return fn(); const t = b.textContent; b.dataset.sure = 1; b.textContent = words; setTimeout(() => { delete b.dataset.sure; b.textContent = t; }, 5000); };
  async function act(fn) { if (busy) return; busy = true; tell("Working…"); try { msg = await fn() || ""; } catch (e) { msg = e.message; } busy = false; draw(); }
  function wireForms() {
    const go = async l => { keepCode(""); adding = false; id = l; B = null; scrollTo(0, 0); await load(true); if (!B) throw new Error(msg); };
    $("lg-join").onsubmit = e => { e.preventDefault(); const c = $("lg-code").value.trim(), n = $("lg-n1").value.trim(); act(async () => go(await rpc("join_league", { invite: c, nick: n }))); };
    $("lg-make").onsubmit = e => { e.preventDefault(); const a = $("lg-name").value.trim(), n = $("lg-n2").value.trim(); act(async () => { await go(await rpc("create_league", { name: a, nick: n })); return "Your league is ready. Copy the invite link and send it to your friends."; }); };
  }
  function wire(url, weeks) {
    const move = d => { gw = weeks[weeks.indexOf(gw) + d]; draw(); }; $("lg-prev").onclick = () => move(-1); $("lg-next").onclick = () => move(1);
    if ($("lg-list")) { $("lg-list").onclick = e => { const b = e.target.closest("[data-l]"); if (b) show(b.dataset.l); }; const on = $("lg-list").querySelector("[aria-pressed=true]"); if (on) $("lg-list").scrollLeft = on.offsetLeft - $("lg-list").offsetLeft - 40; }
    $("lg-invite").onclick = async () => { try { if (navigator.share && matchMedia("(pointer:coarse)").matches) await navigator.share({ title: B.name, text: `Join my score prediction league, ${B.name}`, url }); else { await navigator.clipboard.writeText(url); tell("Invite link copied. Send it to your friends."); } } catch (e) { if (e.name !== "AbortError") tell(url); } };
    $("lg-more").onclick = () => { adding = true; msg = ""; draw(); scrollTo(0, 0); };
    $("lg-leave").onclick = e => sure(e.target, "Tap again to leave", () => act(async () => { await rpc("leave_league", { league: id }); id = null; B = null; await load(true); }));
    box.querySelectorAll("[data-out]").forEach(b => b.onclick = () => sure(b, "Tap again to remove", () => act(async () => { await rpc("remove_member", { member: b.dataset.out }); await load(); })));
    $("lg-cards").onclick = e => { const c = e.target.closest("[data-m]"), b = e.target.closest("button"); if (!c || !b) return; const m = M.find(m => m.id === +c.dataset.m), p = P.get(m.id) || { m: m.id, h: null, a: null, s: null, b: false }; if (b.dataset.k) { const k = b.dataset.k, was = p[k]; p[k] = Math.max(0, Math.min(15, was === null ? (b.dataset.d === "1" ? 1 : 0) : was + +b.dataset.d)); const o = k === "h" ? "a" : "h"; if (p[o] === null) p[o] = 0; } else if ("b" in b.dataset) { double(m, p); } else return; P.set(m.id, p); change(m, p); };
    $("lg-cards").onchange = e => { if (!("s" in e.target.dataset)) return; const m = M.find(m => m.id === +e.target.closest("[data-m]").dataset.m), p = P.get(m.id) || { m: m.id, h: null, a: null, s: null, b: false }; p.s = +e.target.value || null; P.set(m.id, p); change(m, p); };
  }
  /* Show another of your leagues. The one on screen stays until the new one has loaded, and comes back if it can't be. */
  async function show(l) {
    if (l === id && B && B.id === l) return; id = l; $("lg-list").querySelectorAll("[data-l]").forEach(b => b.setAttribute("aria-pressed", b.dataset.l === l)); tell("Loading…"); await load(false, true);
    const b = $("lg-list") && $("lg-list").querySelector("[aria-pressed=true]"); if (b && document.activeElement === document.body) b.focus({ preventScroll: true });
  }
  function double(m, p) {
    if (p.b) { p.b = false; return; } const old = M.filter(x => x.gw === m.gw && x.id !== m.id && (P.get(x.id) || {}).b); if (old.some(started)) { tell("Your double for this gameweek has already kicked off."); return; } old.forEach(x => { P.get(x.id).b = false; redraw(x); }); p.b = true;
  }
  function redraw(m) { const c = box.querySelector(`[data-m="${m.id}"]`); if (!c) return; const at = document.activeElement, was = c.contains(at) ? (at.dataset.k ? `[data-k="${at.dataset.k}"][data-d="${at.dataset.d}"]` : "b" in at.dataset ? "[data-b]" : "s" in at.dataset ? "[data-s]" : "") : ""; c.outerHTML = card(m); if (was) { const n = box.querySelector(`[data-m="${m.id}"] ${was}`); if (n) n.focus(); } }
  function change(m, p) {
    if (p.h === null) { notes[m.id] = "Set the score to save this pick"; return redraw(m); }
    notes[m.id] = "Saving…"; redraw(m); clearTimeout(timers[m.id]);
    timers[m.id] = setTimeout(async () => {
      const sent = JSON.stringify([p.h, p.a, p.s, p.b]);
      try { await rpc("save_pick", { match: m.id, gw: m.gw, kickoff: m.ko, home: p.h, away: p.a, scorer: p.s, banker: p.b }); if (sent !== JSON.stringify([p.h, p.a, p.s, p.b])) return; p.t = new Date().toISOString(); notes[m.id] = "Saved"; }
      catch (e) { notes[m.id] = "Not saved. " + e.message; }
      redraw(m); const l = M.filter(x => x.gw === gw && !started(x)); if ($("lg-count")) $("lg-count").textContent = `${l.filter(x => P.has(x.id) && P.get(x.id).t).length} of ${l.length} open matches picked`;
    }, 600);
  }

  /* ---------- loading ---------- */
  async function load(fresh, moved) {
    if (state.mode !== "account") return; let want;
    try {
      if (fresh || !L) L = await rpc("my_leagues"); if (!L.length) { B = null; return draw(); }
      if (!L.some(l => l.id === id)) { let last = ""; try { last = localStorage.getItem("fpl-league"); } catch (e) {} id = (L.find(l => l.id === last) || L[0]).id; }
      want = id; const [b, mine, r] = await Promise.all([rpc("league_board", { league: want }), rpc("my_picks"), X.ask("matches").catch(() => Promise.reject(new Error("The match list didn't load. Try again in a minute.")))]);
      if (want !== id) return;      // another league was opened meanwhile
      const same = B && B.id === want; B = b; M = r.matches; try { localStorage.setItem("fpl-league", want); } catch (e) {} const typing = Object.values(notes).includes("Saving…"); if (!typing) P = new Map(mine.map(p => [p.m, p])); gw = gw || window.League.current(M); msg = "";
      if (!typing || moved || !same) draw(); clearTimeout(tick); if (M.some(m => started(m) && !m.done)) tick = setTimeout(() => { if (opened && !document.hidden && !box.contains(document.activeElement)) load(); }, 60000);
    } catch (e) { if (want && want !== id) return; msg = e.message; if (moved && B) id = B.id; draw(); }
  }
  window.Friends = {
    init(x) { X = x; box = $("lg"); const u = new URLSearchParams(location.search), c = (u.get("join") || "").replace(/[^a-z0-9]/gi, "").slice(0, 12); if (c) { keepCode(c.toUpperCase()); u.delete("join"); history.replaceState(null, "", location.pathname + (u.size ? "?" + u : "") + "#league"); } },
    state(s) { const was = state.mode; state = { ...s }; if (opened) { draw(); if (s.mode === "account" && was !== "account") load(); } },
    open() { const again = opened; opened = true; draw(); if (!again || !B) load(); }, close() { opened = false; clearTimeout(tick); },
  };
})();
