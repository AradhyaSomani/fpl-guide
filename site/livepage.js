/* The Live page: a team's points while matches are on, its estimated rank, every match with its bonus so far, and mini-league tables. The scoring itself is in live.js. */
(function () {
  const $ = i => document.getElementById(i), n = v => Number(v).toLocaleString(), time = d => new Date(d).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), day = d => new Date(d).toLocaleDateString([], { weekday: "short" }), many = (k, w) => `${k} ${w}${k === 1 ? "" : "es"}`;
  const CHIP = { wildcard: "Wildcard", freehit: "Free Hit", bboost: "Bench Boost", "3xc": "Triple Captain" };
  let X, L = null, S = null, V = null, F = null, seen = null, P = null, feed = [], lg = 0, opened = false, tick = null, at = 0, err = "", asked = {}, busy = false, dead = false, shown = 0;

  const ask = path => X.ask(path);
  const on = () => !!L && L.matches.some(m => m.st === 1), going = () => !!L && !L.final, own = () => S && S.id === +X.team() && S.gw === L.gw;
  /* The squad looked up for this page, or until that arrives the one My team has already loaded, which comes without the leagues. */
  const mine = () => { const t = X.team(); if (!t || !L) return null; if (own()) return S; const q = X.squad(L.gw); return q ? { ...q, id: +t, gw: L.gw, leagues: [] } : null; };
  const total = q => { const r = Live.score(q, L); return { ...r, live: q.t + r.pts - q.cost }; };

  /* ---------- loading ---------- */
  async function refresh(force) {
    if (busy) return; if (!force && Date.now() - at < 20000 && !(opened && X.team() && L && !own())) return again(); busy = true; clearTimeout(tick);
    try {
      const was = L && L.gw, fresh = await ask("live"), id = X.team(); hear(L, fresh); L = fresh; P = null; at = Date.now(); err = ""; if (was && was !== L.gw) { S = V = F = seen = null; asked = {}; feed = []; }
      if (opened && id && (!own() || at - S.at > (on() ? 55000 : 600000))) { X.changed(); draw(); try { const had = own(); S = { ...await ask(`squad?id=${id}`), at }; P = null; if (!had) seen = null; } catch (e) { if (!mine()) err = e.message; } }
      X.changed(); draw(); if (opened && mine()) { league(); field(); }
    } catch (e) { if (e.none && !L) { dead = true; busy = false; return X.gone(); } err = e.message === "offline" || e.name === "TypeError" ? "Couldn't reach the live scores. Trying again shortly." : e.message; draw(); }
    busy = false; again();
  }
  /* Goals, assists, cards and bonus changes, newest first. They're kept for this visit, so a reload doesn't lose them. */
  function hear(was, now) {
    let old = false;
    if (!was) { try { const k = JSON.parse(sessionStorage.getItem("fpl-feed")); if (k && k.gw === now.gw) { feed = k.feed; was = k.L; old = Date.now() - k.at > 180000; } } catch (e) {} }
    const at = Date.now(), got = Live.news(was && was.gw === now.gw ? was : null, now).map(e => ({ ...e, at: was && !old ? at : 0 })); feed = [...got, ...(was ? feed : [])].slice(0, 400);
    try { sessionStorage.setItem("fpl-feed", JSON.stringify({ gw: now.gw, at, feed, L: { gw: now.gw, matches: now.matches.map(m => ({ id: m.id, st: m.st })), why: now.why } })); } catch (e) {}
  }
  /* Twice a minute while something is happening, now and then otherwise, and never while the page is hidden. */
  function again() {
    clearTimeout(tick); if (!(opened || X.watching()) || document.hidden || (L && L.final && !err)) return;
    const soon = !L || err || L.matches.some(m => m.st === 1 || (m.st === 0 && Date.parse(m.ko) - Date.now() < 300000)); tick = setTimeout(() => refresh(true), soon ? 30000 : 300000);
  }
  async function league() {
    const s = mine(); if (!s || !s.leagues.length) return; if (!s.leagues.some(l => l.id === lg)) { let k = 0; try { k = +localStorage.getItem("fpl-live-league"); } catch (e) {} lg = (s.leagues.find(l => l.id === k) || s.leagues[0]).id; }
    const want = lg; if (V && V.id === want && V.gw === L.gw && Date.now() - V.at < 1800000) return drawLeague(); $("lv-lnote").textContent = "Loading the table…"; if (!V || V.id !== want) $("lv-tab").innerHTML = "";
    try { const v = await ask(`rivals?id=${want}&gw=${L.gw}`); if (want === lg) { V = { ...v, at: Date.now() }; drawLeague(); } } catch (e) { if (want === lg && (!V || V.id !== want)) $("lv-lnote").textContent = e.message; }
  }
  async function field() {
    const s = mine(); if (F || asked.field || !going() || !s || !s.r) return; asked.field = true; const gw = L.gw;
    const got = (await Promise.all([0, 1, 2, 3].map(p => ask(`field?gw=${gw}&part=${p}`).catch(() => null)))).filter(Boolean); if (gw !== L.gw) return;
    if (got.length >= 3) F = { gw, n: got[0].n, known: got.flatMap(g => g.known), teams: got.flatMap(g => g.teams).map(a => ({ w: a[0], t: a[1], cost: a[2], chip: a[3], c: a[4], v: a[5], ids: a[6] })) }; else setTimeout(() => { asked.field = false; }, 120000);
    P = null; draw(); X.changed();
  }

  /* ---------- drawing ---------- */
  const nm = i => X.esc((L.el[i] || ["Unknown"])[0]), minute = m => { let k = m.min || 0; for (const i in L.why) { const e = L.el[i]; if (e && (e[1] === m.h || e[1] === m.a) && L.matches.filter(x => x.h === e[1] || x.a === e[1]).length === 1) k = Math.max(k, e[4]); } return k; };
  /* What the sample says about your team, worked out once for each set of scores. */
  const pic = () => { const q = mine(); if (!q || !q.r || !F || F.gw !== L.gw) return null; if (!P || P.id !== q.id) P = { id: q.id, v: Live.picture(q, F.teams, F.known, F.n, L) }; return P.v; };
  function place(q, r) {                                    // FPL's own rank when it has counted the same points as this page, otherwise the estimate
    if (L.final || q.fpl.total === r.live) return { rank: q.fpl.rank, own: true };
    const v = pic(); return v ? { rank: Live.round(v.rank), own: false } : null;
  }
  const near = v => Math.round(v * 100) + "%", sg = v => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}`, tone = v => v > .05 ? "up" : v < -.05 ? "down" : "";
  function drawFigures() {
    const q = mine(); if (!q || !opened || !L) return; const r = total(q), p = place(q, r), v = pic(), up = p ? q.r - p.rank : 0, tile = (k, v, s) => `<div>${k}<b>${v}</b>${s ? `<small>${s}</small>` : ""}</div>`, wait = asked.field === false || F ? "Not known yet" : "Working…";
    const step = (d, w) => d > 0 ? `<span class="up">▲ ${n(d)}</span> ${w}` : d < 0 ? `<span class="down">▼ ${n(-d)}</span> ${w}` : `Level ${w}`, d = v ? r.pts - v.beat : 0;
    $("lv-figs").innerHTML = tile(L.final ? "Gameweek points" : "Live points", r.pts, [q.cost ? `Before a ${q.cost}-point hit` : "", CHIP[q.chip] || "", `Average ${L.avg}`].filter(Boolean).join(". ")) +
      tile(L.final ? "Overall rank" : "Live rank", p ? n(p.rank) : q.r ? wait : "Not known yet", p && q.r ? step(p.own ? up : up < 0 ? -Live.round(-up) : up && Live.round(up), "this week") + (p.own ? "" : ", estimated") : "") +
      (q.r && !L.final ? tile("Points to beat", v ? v.beat : wait, v ? d > 0 ? `<span class="up">You're ${d} over</span>, so your rank is rising` : d < 0 ? `<span class="down">You're ${-d} short</span> of a green arrow` : "You're just level" : "") : "") +
      (q.fpl.week ? tile("Gameweek rank", n(q.fpl.week), `Top ${Math.max(1, Math.ceil(q.fpl.week / L.n * 100))}%`) : "") +
      tile("Still to play", L.final ? 0 : `${r.left} of ${r.plays.length}`, r.now ? `${r.now} playing now` : "") + (q.home ? tile(`Rank in ${X.esc(q.home.name)}`, n(q.home.rank), step(q.home.was - q.home.rank, "this week")) : "");
  }
  /* The score of every match along the top. */
  function drawStrip() {
    $("lv-strip").innerHTML = L.matches.map(m => `<button type="button" class="sc ${m.st === 1 ? "now" : ""}" data-m="${m.id}" aria-label="${X.esc(X.club(m.h))} ${m.st ? `${m.hs}, ` : "v "}${X.esc(X.club(m.a))}${m.st ? ` ${m.as}` : ""}"><b>${m.h} ${m.st ? `${m.hs}–${m.as}` : "v"} ${m.a}</b><small>${m.st === 1 ? `${minute(m)}'` : m.st ? "Full time" : `${day(m.ko)} ${time(m.ko)}`}</small></button>`).join("");
    const m = L.matches.find(m => m.st === 1) || L.matches.find(m => !m.st), el = m && m.id !== shown && $("lv-strip").querySelector(`[data-m="${m.id}"]`);
    if (el && el.offsetParent) { shown = m.id; $("lv-strip").scrollLeft = el.offsetLeft - $("lv-strip").offsetLeft - 8; }      // start at the match that matters now
  }
  function drawFeed() {
    const q = mine(), v = pic(), r = q && total(q), ids = q ? q.ids : [], mult = i => { const p = r && r.plays.find(p => p.id === i); return p ? p === r.cap ? r.k : 1 : 0; };
    const word = e => { const N = Live.TELL[e.k] || e.k, gone = e.p < 0 && !["own_goals", "penalties_missed", "red_cards", "yellow_cards"].includes(e.k); return e.k === "bonus" ? e.ko ? "Bonus" : `Bonus ${gone ? "down" : "up"}` : e.k === "clean_sheets" ? gone ? "Clean sheet lost" : "Clean sheet points" : gone ? `${N} taken back` : ["goals_scored", "assists", "own_goals"].includes(e.k) && e.n > 1 ? `${N} x${e.n}` : N; };
    const rows = feed.filter(e => e.m || e.big || ids.includes(e.id)).slice(0, 60).map(e => {
      const when = e.at ? time(e.at) : e.ko ? day(e.ko) : "Earlier"; if (e.m) { const m = L.matches.find(m => m.id === e.m); return m ? `<div class="ev"><small>${when}</small><div><strong>${e.k === "on" ? "Kick-off" : "Full time"}</strong><small>${X.esc(X.club(m.h))} ${e.k === "on" ? "v" : `${m.hs ?? 0} – ${m.as ?? 0}`} ${X.esc(X.club(m.a))}</small></div></div>` : ""; }
      const x = L.el[e.id] || ["Unknown", ""], k = mult(e.id), has = ids.includes(e.id), o = v ? v.own[e.id] || 0 : null, by = o === null ? null : e.p * (k - o), pts = `${e.p > 0 ? "+" : "−"}${Math.abs(e.p)} point${Math.abs(e.p) === 1 ? "" : "s"}`;
      return `<div class="ev ${has ? "mine" : ""}"><small>${when}</small><div><strong>${word(e)}: <button type="button" class="nm" data-player="${e.id}">${X.esc(x[0])}</button></strong><small>${x[1]}, ${pts}${!q ? "" : k > 1 ? `. Your captain, so ${k === 3 ? "triple" : "double"}` : k ? ". In your team" : has ? ". On your bench" : ". Not in your team"}</small></div>${by === null || Math.abs(by) < .05 ? "" : `<div class="n ${tone(by)}" title="Compared with teams around your rank">${sg(by)}</div>`}</div>`;
    }).join("");
    $("lv-feed").innerHTML = rows || `<p class="note">${L.final ? "Every match is over." : "Goals, assists, cards and bonus show up here as they happen. Keep this page open during matches."}</p>`; $("lv-feedn").hidden = !rows || !v;
  }
  /* Which players are moving your rank, either way, and how far off the next big ranks are. */
  function drawMoves() {
    const v = pic(), q = mine(), box = $("lv-move"); box.hidden = $("lv-goalb").hidden = $("lv-capb").hidden = !v; if (!v) return; const r = total(q), lead = r.pts - v.avg, by = (a, b) => Math.abs(b.by) - Math.abs(a.by);
    const left = p => p.on ? "Playing now" : p.done || p.mins ? "" : "Still to play", row = m => `<div class="li"><div><strong><button type="button" class="nm" data-player="${m.p.id}">${X.esc(m.p.name)}</button></strong><small>${[`${m.p.team}, ${m.p.pts} point${m.p.pts === 1 ? "" : "s"}`, m.mine > 1 ? "your captain" : m.mine ? "" : q.ids.includes(m.p.id) ? "on your bench" : "not in your team", `around you ${near(m.own)}`, left(m.p).toLowerCase()].filter(Boolean).join(", ")}</small></div><div class="n ${tone(m.by)}">${sg(m.by)}</div></div>`;
    const list = (id, L, none) => $(id).innerHTML = L.map(row).join("") || `<p class="note">${none}</p>`, open = m => !m.p.done && !m.p.out;
    $("lv-lead").innerHTML = `You're <b class="${tone(lead)}">${Math.abs(lead).toFixed(1)} points ${lead < 0 ? "behind" : "ahead of"}</b> the average team around your rank. "Around you" is how many of those teams have a player, with captains counted twice.`;
    list("lv-help", v.moves.filter(m => m.by > .05).sort(by).slice(0, 6), "Nobody yet."); list("lv-hurt", v.moves.filter(m => m.by < -.05).sort(by).slice(0, 6), "Nobody yet.");
    const next = v.moves.filter(m => open(m) && Math.abs(m.mine - m.own) > .05).sort((a, b) => Math.abs(b.mine - b.own) - Math.abs(a.mine - a.own)).slice(0, 6), who = m => m.mine > m.own ? "want" : "dread";
    $("lv-watchb").hidden = !next.length; $("lv-watch").innerHTML = next.map(m => `<div class="li"><div><strong><button type="button" class="nm" data-player="${m.p.id}">${X.esc(m.p.name)}</button></strong><small>${m.p.team}, ${m.mine ? "in your team" : q.ids.includes(m.p.id) ? "on your bench" : "not in your team"}, around you ${near(m.own)}</small></div><div class="n ${who(m) === "want" ? "up" : "down"}">${sg(m.mine - m.own)}</div></div>`).join("");
    $("lv-goals").innerHTML = v.goals.map(([g, d]) => `<div class="li"><div><strong>Top ${g >= 1e6 ? `${g / 1e6} million` : n(g)}</strong></div><div class="n">${d} point${d === 1 ? "" : "s"} away</div></div>`).join("") || `<p class="note">You're already near the very top.</p>`;
    $("lv-caps").innerHTML = v.caps.slice(0, 4).map(([i, s]) => `<div class="li"><div><strong>${nm(i)}</strong>${i === q.c ? "<small>Your captain</small>" : ""}</div><div class="n">${near(s)}</div></div>`).join("") + (v.chips.length ? `<p class="note">Chips played: ${v.chips.map(([k, s]) => `${CHIP[k] || X.esc(k)} ${near(s)}`).join(", ")}.</p>` : "");
  }
  const BALL = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="#fff" stroke="#0f241a" stroke-width="1.600"/><path d="m10 6 3.800 2.800-1.500 4.400H7.700L6.200 8.800z" fill="#0f241a"/><path d="M10 6V1.500M13.800 8.800l4.200-1.500M12.300 13.200l2.700 3.600M7.700 13.200 5 16.800M6.200 8.800 2 7.300" stroke="#0f241a" stroke-width="1.400"/></svg>';
  /* What a player has done, as small marks under the points. */
  function marks(p) {
    const w = Object.fromEntries((L.why[p.id] || []).map(w => [w[0], w])), m = (k, html, cls = "") => w[k] ? `<em class="${cls}" title="${Live.NAME[k]}${w[k][1] > 1 ? `: ${w[k][1]}` : ""}">${html}</em>` : "", x = k => w[k] && w[k][1] > 1 ? w[k][1] : "";
    const out = m("goals_scored", BALL + x("goals_scored"), "g") + m("assists", "A" + x("assists")) + (w.clean_sheets && ["GKP", "DEF"].includes(p.pos) ? m("clean_sheets", "CS") : "") + m("defensive_contribution", "D") + m("yellow_cards", "", "yc") + m("red_cards", "", "rc") + (w.bonus ? `<em class="b" title="Bonus">+${w.bonus[2]}</em>` : ""); return out ? `<span class="mks">${out}</span>` : "";
  }
  /* A squad on a pitch: points so far with the captain's doubled, and who is playing, still to play or out. */
  function show(el, r, fresh) {
    const fx = p => { const M = L.matches.filter(m => m.h === p.team || m.a === p.team); return M.map(m => { const o = m.h === p.team ? `${m.a} (H)` : `${m.h} (A)`; return m.st === 1 ? `${p.mins}' v ${m.h === p.team ? m.a : m.h}` : m.st ? o : `${day(m.ko)} ${time(m.ko)}`; }).join(", ") || "No match"; }, wait = p => !p.played && !p.done;
    const all = [...r.xi, ...r.bench], was = el.was || {}, hot = el.hot ??= {}; for (const p of all) if (was[p.id] !== undefined && was[p.id] !== p.pts) hot[p.id] = Date.now() + 4000;      // a shirt flashes when its points change
    X.pitch(el, { xi: r.xi, bench: r.bench, captain: r.cap, vice: r.moved ? null : r.vice }, { text: p => wait(p) ? "–" : p.pts * (p === r.cap ? r.k : 1), fx, fresh, marks, extra: p => `${p.on ? "now" : wait(p) ? "wait" : p.out ? "out" : ""} ${hot[p.id] > Date.now() ? "bump" : ""}` }); el.was = Object.fromEntries(all.map(p => [p.id, p.pts]));
  }
  /* The players only one of you has, with what they're worth now. */
  function versus(r) {
    const m = mine(); if (!m) return ""; const me = total(m), worth = r => new Map(r.plays.map(p => [p.id, { p, n: p.pts * (p === r.cap ? r.k : 1) }])), a = worth(me), b = worth(r), only = (x, y) => [...x.values()].map(o => ({ ...o, n: o.n - (y.get(o.p.id) || { n: 0 }).n })).filter(o => o.n > 0 || !y.has(o.p.id)).sort((x, y) => y.n - x.n).map(o => `${X.esc(o.p.name)} ${o.n}`).join(", ") || "nobody";
    return `<br><b>Playing for them, not you:</b> ${only(b, a)}.<br><b>Playing for you, not them:</b> ${only(a, b)}.`;
  }
  function drawTeam() {
    const q = seen || mine(), has = !!q; $("lv-side").hidden = !has; $("lv-none").hidden = has || !!err; $("lv-figs").hidden = !mine(); $("lv-lg").hidden = !mine() || !mine().leagues.length; $("lv-desk").classList.toggle("one", !has); if (!has) return;
    const r = total(q); show($("lv-pitch"), r, new Set(r.subs.filter(s => s.sure).map(s => s.on.id)));
    $("lv-who").innerHTML = seen ? `<p><b>${X.esc(seen.name)}</b>, ${X.esc(seen.who)}. ${r.pts} points this gameweek.${versus(r)}</p><button type="button" class="q" id="lv-back">Back to my team</button>` : ""; if (seen) $("lv-back").onclick = () => { seen = null; drawTeam(); };
    const bench = r.plays.length === 15 ? 0 : r.bench.reduce((s, p) => s + p.pts, 0), li = (a, b, c = "") => `<div class="li"><div><strong>${a}</strong><small>${b}</small></div>${c ? `<div class="n">${c}</div>` : ""}</div>`, gone = r.xi.filter(p => p.out);
    $("lv-note").innerHTML = `<h3>${L.final ? "Subs and captain" : "Automatic subs and captain"}</h3>` + (r.moved ? li(`${X.esc(r.cap.name)} is captain now`, `The captain, ${nm(q.c)}, didn't play, so the vice-captain's points count ${r.k === 3 ? "three times" : "twice"}`) : !r.cap ? li("No captain's points", "Neither the captain nor the vice-captain played") : "") +
      r.subs.map(s => li(`${X.esc(s.on.name)} on for ${X.esc(s.off.name)}`, s.sure ? `${X.esc(s.off.name)} didn't play` : `${X.esc(s.off.name)} didn't play. This happens only if ${X.esc(s.on.name)} plays`, s.sure ? "+" + s.on.pts : "")).join("") + (gone.length ? li(`No sub for ${gone.map(p => X.esc(p.name)).join(", ")}`, "Nobody on the bench can come on and keep a legal line-up") : "") +
      `<p class="note">${r.subs.length || r.moved || gone.length ? "" : L.final ? "No automatic subs were needed. " : "No automatic subs so far. "}${r.plays.length === 15 ? "Bench Boost is on, so all 15 count." : `${bench} point${bench === 1 ? "" : "s"} left on the bench.`}</p>`;
  }
  function drawMatches() {
    const order = m => m.st === 1 ? 0 : m.st === 0 ? 1 : 2, club = X.club, shown = new Set([...$("lv-m").querySelectorAll("details[open]")].map(d => d.dataset.m)), ids = mine() ? mine().ids : [];
    const table = m => { const P = Object.entries(L.el).filter(([, e]) => e[6] && (e[1] === m.h || e[1] === m.a)).sort((a, b) => b[1][3] - a[1][3] || (b[1][7] || 0) - (a[1][7] || 0)); return `<div class="scroll"><table><tr><th class="name">Player</th><th>Points</th><th>Mins</th><th title="Bonus point score">BPS</th><th>xG</th><th>xA</th></tr>${P.map(([i, e]) => `<tr class="${ids.includes(+i) ? "me" : ""}"><td class="name"><button type="button" class="nm" data-player="${i}">${X.esc(e[0])}</button> <small>${e[1]}</small></td><td><b>${e[3]}</b></td><td>${e[4]}</td><td>${e[7] ?? ""}</td><td>${(e[8] || 0).toFixed(2)}</td><td>${(e[9] || 0).toFixed(2)}</td></tr>`).join("")}</table></div>`; };
    $("lv-m").innerHTML = [...L.matches].sort((a, b) => order(a) - order(b) || (a.st === 2 ? -1 : 1) * (Date.parse(a.ko) - Date.parse(b.ko))).map(m => {
      const goals = m.st ? [...m.g.map(([i, k]) => nm(i) + (k > 1 ? ` ${k}` : "")), ...m.og.map(([i]) => `${nm(i)} (own goal)`)].join(", ") : "", b = m.st && m.b.length ? m.b.map(([i, k]) => `${nm(i)} ${k}`).join(", ") : "";
      return `<div class="mt lm ${m.st === 1 ? "now" : ""}" id="lm-${m.id}"><p><span>${X.shirt(m.h)}${X.esc(club(m.h))}</span><b>${m.st ? `${m.hs} – ${m.as}` : time(m.ko)}</b><span>${X.esc(club(m.a))}${X.shirt(m.a)}</span></p><small>${m.st === 1 ? `<span class="tag">${minute(m)} min</span>` : m.st ? "Full time" : day(m.ko)}${goals ? `. Goals: ${goals}` : ""}${b ? `<br>${m.sure ? "Bonus" : "Bonus as it stands"}: ${b}` : m.st === 1 && minute(m) < 20 ? "<br>Bonus shows from the 20th minute" : ""}</small>${m.st ? `<details data-m="${m.id}" ${shown.has(String(m.id)) ? "open" : ""}><summary>Every player's points</summary>${table(m)}</details>` : ""}</div>`;
    }).join("") || "<p>No matches this gameweek.</p>";
  }
  function drawLeague() {
    const s = mine(); if (!s || !V || !opened) return; $("lv-which").innerHTML = s.leagues.map(l => `<option value="${l.id}">${X.esc(l.name)}`).join(""); $("lv-which").value = lg;
    const R = V.teams.map(q => ({ q: q.id === s.id ? { ...q, ...s, name: q.name, t: q.t } : q, ...total(q) })).sort((a, b) => b.live - a.live), pos = r => 1 + R.filter(x => x.live > r.live).length;
    $("lv-tab").innerHTML = `<thead><tr><th class="name">Team</th><th>GW${L.gw}</th><th>Total</th><th>Left</th><th>Captain</th></tr></thead><tbody>${R.map(r => { const p = pos(r), d = r.q.last ? r.q.last - p : 0; return `<tr class="${r.q.id === s.id ? "me" : ""}"><td class="name">${p}. <button type="button" class="nm" data-see="${r.q.id}">${X.esc(r.q.name)}</button> ${d > 0 ? `<span class="up" title="Up ${d}">▲${d}</span>` : d < 0 ? `<span class="down" title="Down ${-d}">▼${-d}</span>` : ""}<br><small>${X.esc(r.q.who)}</small></td><td>${r.pts}${r.q.cost ? `<br><small>−${r.q.cost} hit</small>` : ""}</td><td class="tot">${n(r.live)}</td><td>${L.final ? 0 : r.left + r.now}</td><td>${r.cap ? X.esc(r.cap.name) : "None"}${CHIP[r.q.chip] ? `<br><small>${CHIP[r.q.chip]}</small>` : ""}</td></tr>`; }).join("")}</tbody>`;
    $("lv-lnote").textContent = `${V.more ? "Showing the first 50 teams. " : ""}Tap a team to see its line-up. Left is how many players are still to finish. Arrows compare with the end of last gameweek.`;
  }
  function draw() {
    if (!opened) return; const have = !!L; $("lv-t").textContent = !have ? "Live points" : L.final ? `Gameweek ${L.gw}, final` : `Gameweek ${L.gw} live`; $("lv-on").hidden = !on(); $("lv-strip").hidden = $("lv-mb").hidden = !have;
    if (have) {
      const a = L.matches.filter(m => m.st === 1).length, b = L.matches.filter(m => m.st === 0), next = b[0] && Date.parse(b[0].ko) > Date.now() ? ` The next one starts ${day(b[0].ko)} at ${time(b[0].ko)}.` : "";
      $("lv-sub").textContent = err || (L.final ? "FPL has confirmed these points." : a ? `${many(a, "match")} in play.` : b.length ? `${many(b.length, "match")} still to come.${next}` : `Every match is finished. FPL checks the points before they're final.`); ago();
      drawStrip(); drawTeam(); drawFigures(); drawFeed(); drawMatches(); drawMoves(); drawLeague();
    } else $("lv-sub").textContent = err || "Loading…";
    $("lv-desk").hidden = !have;
  }

  const ago = () => { const s = Math.round((Date.now() - at) / 1000); $("lv-ago").textContent = !at || !L ? "" : s < 10 ? "Updated just now" : s < 90 ? `Updated ${Math.round(s / 5) * 5} seconds ago` : `Updated ${Math.round(s / 60)} minutes ago`; };
  const wake = () => { if (!dead && (opened || X.watching())) refresh(); };
  window.LivePage = {
    init(x) {
      X = x; $("lv-which").onchange = () => { lg = +$("lv-which").value; try { localStorage.setItem("fpl-live-league", lg); } catch (e) {} league(); };
      $("lv-tab").onclick = e => { const b = e.target.closest("[data-see]"), t = b && V.teams.find(t => t.id === +b.dataset.see); if (!t) return; seen = t.id === mine().id ? null : t; drawTeam(); $("lv-desk").scrollIntoView({ block: "start" }); };
      $("lv-strip").onclick = e => { const b = e.target.closest("[data-m]"), m = b && $(`lm-${b.dataset.m}`); if (!m) return; const d = m.querySelector("details"); if (d) d.open = true; m.scrollIntoView({ block: "center" }); };
      setInterval(() => { if (opened && !document.hidden) ago(); }, 5000); document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); }); refresh(true);
    },
    open() { if (opened) return; opened = true; draw(); if (!busy) refresh(true); else setTimeout(wake, 1500); }, close() { opened = false; clearTimeout(tick); },
    /* For the rest of the site: is a gameweek under way, and what has a player got from it so far? */
    now: () => L ? { gw: L.gw, final: L.final, on: on(), avg: L.avg, el: L.el, why: L.why, at: time(at), begun: t => L.matches.some(m => m.st && (m.h === t || m.a === t)) } : null,
    total, show, wake,
    rank(q, r) { field(); return place(q, r); },
    card(id) {
      const e = L && L.el[id]; if (!e || L.final || !(e[6] || L.matches.some(m => m.st && (m.h === e[1] || m.a === e[1])))) return ""; const w = L.why[id] || [];
      return `<h3>Gameweek ${L.gw} so far: ${e[3]} point${e[3] === 1 ? "" : "s"}</h3>${w.length ? `<dl class="facts">${w.map(([k, v, p]) => `<div><dt>${Live.NAME[k] || X.esc(k)}${k === "clean_sheets" ? "" : ` (${v})`}</dt><dd>${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p)}</dd></div>`).join("")}</dl>` : `<p>${e[6] ? "No points from anything yet." : "Hasn't played."}</p>`}`;
    },
  };
})();
