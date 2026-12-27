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
  function rank(me, F, A, N, L) {
    const P = [...A, [me.t, me.r]].filter(a => a[1] > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]).filter((a, i, l) => !i || (a[0] < l[i - 1][0] && a[1] > l[i - 1][1])); if (P.length < 8 || F.length < 60) return null;
    P.push([Math.min(0, P[P.length - 1][0] - 1), Math.max(N, P[P.length - 1][1] + 1)]);
    const ahead = t => {                                    // how many teams had more than t points before this gameweek
      if (t >= P[0][0]) { const a = P[0], b = P[Math.min(4, P.length - 1)], s = Math.log(b[1] / a[1]) / (a[0] - b[0]); return Math.max(0, a[1] * Math.exp(-s * (t - a[0])) - 1); }
      let lo = 0, hi = P.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m][0] > t) lo = m; else hi = m; }
      const a = P[lo], b = P[hi], f = Math.max(0, Math.min(1, (a[0] - t) / (a[0] - b[0]))); return Math.exp(Math.log(a[1]) + (Math.log(b[1]) - Math.log(a[1])) * f) - 1;
    };
    const place = r => Math.pow(Math.max(1, r) / N, .4), at = place(me.r > 0 ? me.r : ahead(me.t) + 1); let top = 0, all = 0;
    for (const f of F) { const d = (place(ahead(f.t) + 1) - at) / .11, w = f.w * Math.exp(-d * d / 2); if (w < 1e-9 * f.w) continue; top += w * ahead(me.live - (score(f, L).pts - f.cost)); all += w; }
    return all ? Math.max(1, Math.round(top / all) + 1) : null;
  }
  const round = r => { const k = Math.pow(10, Math.max(0, Math.floor(Math.log10(r)) - 2)); return Math.round(r / k) * k; };   // three figures is as exact as an estimate gets
  const api = { bonus, get, score, squad, rank, round, over, NAME }; if (typeof module !== "undefined") module.exports = api; else root.Live = api;
})(typeof self !== "undefined" ? self : this);
