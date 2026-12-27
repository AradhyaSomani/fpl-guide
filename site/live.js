/* Live scoring: bonus points while matches are on, automatic subs, the captain's armband and an estimate of overall rank. No page code in here. */
(function (root) {
  const MIN = { GKP: 1, DEF: 3, MID: 2, FWD: 1 }, NAME = { minutes: "Minutes", goals_scored: "Goals", assists: "Assists", clean_sheets: "Clean sheet", goals_conceded: "Goals conceded", own_goals: "Own goals", penalties_saved: "Penalties saved", penalties_missed: "Penalties missed", yellow_cards: "Yellow card", red_cards: "Red card", saves: "Saves", bonus: "Bonus", defensive_contribution: "Defensive work" };

  /* FPL's rule: 3, 2 and 1 for the three best bonus scores in a match. Level scores share the higher number, and the places they used up are skipped. */
  function bonus(bps) { const out = {}; for (const [id, v] of bps) { const r = 1 + bps.filter(o => o[1] > v).length; if (r <= 3 && v > 0) out[id] = 4 - r; } return out; }

  /* L is what api/live sends: el[id] = [name, club, position, points, minutes, bonus, played], matches = [{ h, a, st }], st: 0 to come, 1 in play, 2 finished. */
  const over = (L, team) => L.matches.every(m => (m.h !== team && m.a !== team) || m.st === 2);
  const get = (L, id) => { const e = L.el[id] || ["Unknown", "", "MID", 0, 0, 0, 0], done = over(L, e[1]); return { id, name: e[0], team: e[1], pos: e[2], pts: e[3], mins: e[4], bonus: e[5], played: !!e[6], done, out: !e[6] && done, on: L.matches.some(m => m.st === 1 && (m.h === e[1] || m.a === e[1])) }; };

  /* A squad's points right now. S = { ids: 15 in FPL's order, c, v, chip }. Subs follow FPL's rule: once a starter can't play any more, the first sub who has played, or still can, comes on if the line-up stays legal. */
  function score(S, L) {
    const all = S.ids.map(i => get(L, i)), xi = all.slice(0, 11), bench = all.slice(11), subs = [], count = k => xi.filter(p => p.pos === k).length;
    if (S.chip !== "bboost") for (const on of [...bench]) {
      if (on.out) continue; const at = xi.findIndex(o => o.out && (on.pos === "GKP" || o.pos === "GKP" ? on.pos === o.pos : on.pos === o.pos || count(o.pos) > MIN[o.pos])); if (at < 0) continue;
      const off = xi[at]; xi[at] = on; bench[bench.indexOf(on)] = off; subs.push({ on, off, sure: on.played });
    }
    const c = all.find(p => p.id === S.c), v = all.find(p => p.id === S.v), cap = c && !c.out ? c : v && !v.out ? v : null, k = S.chip === "3xc" ? 3 : 2, plays = S.chip === "bboost" ? all : xi;
    const pts = plays.reduce((s, p) => s + p.pts * (p === cap ? k : 1), 0);
    return { xi, bench, subs, cap, vice: v, moved: !!c && c.out && cap === v, k, pts, plays, left: plays.filter(p => !p.done && !p.on && !p.mins).length, now: plays.filter(p => p.on).length };
  }

  /* The same squad, taken from a week of the season's history instead: picks are [player, multiplier, 1 captain or 2 vice], in FPL's order after its own subs, which are undone here. */
  function squad(w, before) {
    const ids = w.picks.map(p => p[0]); for (const [on, off] of [...(w.subs || [])].reverse()) { const a = ids.indexOf(on), b = ids.indexOf(off); if (a >= 0 && b >= 0) [ids[a], ids[b]] = [off, on]; }
    const who = k => (w.picks.find(p => p[2] === k) || [0])[0]; return { t: w.total - w.pts + w.hit, cost: w.hit, chip: w.chip || "", c: who(1), v: who(2), ids, r: before ? before.rank : 0, fpl: { total: w.total, rank: w.rank } };
  }

  /* Overall rank, estimated. F is a sample of teams from all over the table: t their total before this gameweek, w how many teams each stands for, plus their squads.
     A: some teams' exact [total, rank] before this gameweek. The estimate asks: allowing for how far teams near you have moved this week, how many are now ahead of you? */
  const done = new WeakMap(), gains = (F, L) => { const o = done.get(F); if (o && o.L === L) return o.G; const G = F.map(f => { const r = score(f, L); return { r, net: r.pts - f.cost }; }); done.set(F, { L, G }); return G; };
  function table(me, F, A, N, L) {
    const P = [...A, [me.t, me.r]].filter(a => a[1] > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]).filter((a, i, l) => !i || (a[0] < l[i - 1][0] && a[1] > l[i - 1][1])); if (P.length < 8 || F.length < 60) return null;
    P.push([Math.min(0, P[P.length - 1][0] - 1), Math.max(N, P[P.length - 1][1] + 1)]);
    const ahead = t => {                                    // how many teams had more than t points before this gameweek
      if (t >= P[0][0]) { const a = P[0], b = P[Math.min(4, P.length - 1)], s = Math.log(b[1] / a[1]) / (a[0] - b[0]); return Math.max(0, a[1] * Math.exp(-s * (t - a[0])) - 1); }
      let lo = 0, hi = P.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m][0] > t) lo = m; else hi = m; }
      const a = P[lo], b = P[hi], f = Math.max(0, Math.min(1, (a[0] - t) / (a[0] - b[0]))); return Math.exp(Math.log(a[1]) + (Math.log(b[1]) - Math.log(a[1])) * f) - 1;
    };
    const G = gains(F, L), place = r => Math.pow(Math.max(1, r) / N, .4), at = F.map(f => place(ahead(f.t) + 1));
    const near = r => { const c = place(r); return F.map((f, i) => { const d = (at[i] - c) / .11, w = Math.exp(-d * d / 2); return w < 1e-9 ? 0 : f.w * w; }); };      // how much each sampled team says about a team that was at rank r
    const rank = (live, W) => { let top = 0, all = 0; W.forEach((w, i) => { if (w) { top += w * ahead(live - G[i].net); all += w; } }); return all ? Math.max(1, Math.round(top / all) + 1) : null; };
    const need = (goal, W = near(goal)) => { let lo = 0, hi = 4000; while (lo < hi) { const m = (lo + hi) >> 1; if (rank(m, W) <= goal) hi = m; else lo = m + 1; } return lo; };      // the lowest total that reaches a rank right now
    return { G, near, rank, need, from: me.r > 0 ? me.r : ahead(me.t) + 1 };
  }
  const rank = (me, F, A, N, L) => { const T = table(me, F, A, N, L); return T && T.rank(me.live, T.near(T.from)); };

  /* Everything the sample can say about one team right now. S is a squad with t, r and cost.
     beat: gameweek points needed to stay level with last week's rank. goals: total points short of each milestone.
     own: how often teams around this one have each player, counting a captain twice, so points x (mine - own) is what a player does to the team's rank. The effects add up to the lead over those teams. */
  const GOALS = [1000, 1e4, 5e4, 1e5, 25e4, 5e5, 1e6, 2e6, 4e6];
  function picture(S, F, A, N, L) {
    const T = table(S, F, A, N, L); if (!T) return null; const r = score(S, L), live = S.t + r.pts - S.cost, W = T.near(T.from), all = W.reduce((s, w) => s + w, 0); if (!all) return null;
    const own = {}, caps = {}, chips = {}, mine = {}; let avg = 0, sq = 0; for (const p of r.plays) mine[p.id] = p === r.cap ? r.k : 1;
    F.forEach((f, i) => {
      const w = W[i] / all, g = T.G[i].r; if (!w) return; avg += w * g.pts; sq += w * w;
      for (const p of g.plays) own[p.id] = (own[p.id] || 0) + w * (p === g.cap ? g.k : 1); if (f.c) caps[f.c] = (caps[f.c] || 0) + w; if (f.chip) chips[f.chip] = (chips[f.chip] || 0) + w;
    });
    const top = o => Object.entries(o).map(([k, v]) => [isNaN(k) ? k : +k, v]).sort((a, b) => b[1] - a[1]);
    const moves = [...new Set([...Object.keys(own), ...Object.keys(mine)])].map(i => { const p = get(L, +i), m = mine[i] || 0, o = own[i] || 0; return { p, mine: m, own: o, by: p.pts * (m - o) }; });
    const now = T.rank(live, W), goals = GOALS.filter(g => g < N && g < now).map(g => [g, T.need(g) - live]).filter(g => g[1] > 0).slice(-3).reverse();
    return { rank: now, from: T.from, beat: T.need(T.from, W) - S.t + S.cost, avg, own, mine, moves, caps: top(caps), chips: top(chips), goals, teams: Math.round(1 / sq) };
  }

  /* What has happened between two sets of live scores. Without an earlier set, everything so far, latest matches first. */
  const TELL = { goals_scored: "Goal", assists: "Assist", own_goals: "Own goal", penalties_saved: "Penalty saved", penalties_missed: "Penalty missed", red_cards: "Red card", yellow_cards: "Yellow card", clean_sheets: "Clean sheet", defensive_contribution: "Defensive points", saves: "Saves", bonus: "Bonus" }, BIG = ["goals_scored", "own_goals", "penalties_saved", "penalties_missed", "red_cards", "assists"];
  function news(a, b) {
    const out = [], ko = t => Math.max(0, ...b.matches.filter(m => m.st && (m.h === t || m.a === t)).map(m => Date.parse(m.ko)));
    for (const m of b.matches) { const o = a && a.matches.find(x => x.id === m.id); if (o && o.st !== m.st) out.push({ m: m.id, k: m.st === 1 ? "on" : m.st === 2 ? "off" : "" }); }
    for (const id of new Set([...Object.keys(b.why), ...(a ? Object.keys(a.why) : [])])) {
      const e = b.el[id]; if (!e) continue; const at = (S, k) => ((S && S.why[id]) || []).find(w => w[0] === k) || [k, 0, 0];
      for (const k in TELL) { const x = at(a, k), y = at(b, k), n = y[1] - x[1], p = y[2] - x[2]; if (p) out.push({ id: +id, k, n, p, big: BIG.includes(k), ko: a ? 0 : ko(e[1]) }); }
    }
    const order = e => e.m ? 0 : 1 + Object.keys(TELL).indexOf(e.k); return out.filter(e => !e.m || e.k).sort((x, y) => (y.ko || 0) - (x.ko || 0) || order(x) - order(y));
  }
  const round = r => { const k = Math.pow(10, Math.max(0, Math.floor(Math.log10(r)) - 2)); return Math.round(r / k) * k; };   // three figures is as exact as an estimate gets
  const api = { bonus, get, score, squad, rank, picture, news, round, over, NAME, TELL }; if (typeof module !== "undefined") module.exports = api; else root.Live = api;
})(typeof self !== "undefined" ? self : this);
