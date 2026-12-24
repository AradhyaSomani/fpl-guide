/* Friends league: points for score predictions, and the table. No page code in here. */
(function (root) {
  const RULES = { result: 3, goals: 1, exact: 3, scorer: 3 };          // goals: for each side whose number of goals is right. A banker doubles the lot
  const sign = (h, a) => Math.sign(h - a);

  /* One pick against one match. Null until the match starts. A pick saved after kick-off counts for nothing. */
  function points(p, m, banker = p && p.b) {
    if (!m || m.hs === undefined || !p) return null;
    if (Date.parse(p.t) >= Date.parse(m.ko)) return { pts: 0, late: true, parts: [] };
    const parts = [], right = sign(p.h, p.a) === sign(m.hs, m.as), n = (p.h === m.hs) + (p.a === m.as);
    if (right) parts.push(["Right result", RULES.result]); if (n) parts.push([n === 2 ? "Both sides' goals" : "One side's goals", n * RULES.goals]);
    if (n === 2) parts.push(["Exact score", RULES.exact]); if (p.s && m.sc.includes(p.s)) parts.push(["Goalscorer", RULES.scorer]);
    return { pts: parts.reduce((s, x) => s + x[1], 0) * (banker ? 2 : 1), parts, exact: n === 2, right, banker: !!banker };
  }

  /* Everyone's points by gameweek, best first. Level on points: more exact scores, then more right results. */
  function table(members, matches, upto = 38) {
    const M = new Map(matches.map(m => [m.id, m]));
    const row = (x, last) => {
      const gws = {}, used = new Set(); let exact = 0, right = 0;
      for (const p of x.picks.filter(p => M.has(p.m)).sort((a, b) => Date.parse(M.get(a.m).ko) - Date.parse(M.get(b.m).ko))) {
        const m = M.get(p.m); if (m.gw > last) continue; const first = p.b && !used.has(m.gw); if (p.b) used.add(m.gw);       // one banker a gameweek: the first to kick off
        const r = points(p, m, first); if (!r) continue; gws[m.gw] = (gws[m.gw] || 0) + r.pts; exact += r.exact ? 1 : 0; right += r.right ? 1 : 0;
      }
      return { id: x.id, nick: x.nick, me: x.me, owner: x.owner, next: x.next || [], gws, exact, right, total: Object.values(gws).reduce((s, v) => s + v, 0) };
    };
    const order = last => { const R = members.map(x => row(x, last)).sort((a, b) => b.total - a.total || b.exact - a.exact || b.right - a.right || a.nick.localeCompare(b.nick)); R.forEach((r, i) => { const q = R[i - 1]; r.rank = q && q.total === r.total && q.exact === r.exact && q.right === r.right ? q.rank : i + 1; }); return R; };
    const now = order(upto), before = new Map(order(upto - 1).map(r => [r.id, r]));
    return now.map(r => { const b = before.get(r.id); return { ...r, moved: b.total || Object.keys(b.gws).length ? b.rank - r.rank : 0 }; });
  }
  /* The gameweek to show first: the first with a match still to finish. */
  const current = matches => { const left = matches.filter(m => !m.done).sort((a, b) => Date.parse(a.ko) - Date.parse(b.ko))[0]; return left ? left.gw : Math.max(...matches.map(m => m.gw)); };
  const api = { RULES, points, table, current };
  if (typeof module !== "undefined") module.exports = api; else root.League = api;
})(typeof self !== "undefined" ? self : this);
