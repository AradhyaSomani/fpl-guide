// The gameweek as it stands: every match, every player's points, and bonus worked out from FPL's raw scores until FPL adds its own.
const { get, allow, fail, current } = require("./_fpl.js"), { bonus } = require("../live.js");
const POS = { 1: "GKP", 2: "DEF", 3: "MID", 4: "FWD" };

module.exports = async (req, res) => {
  if (!allow(req, res, [])) return;
  try {
    const { all, e } = await current(), [F, V] = await Promise.all([get(`/fixtures/?event=${e.id}`, 25), get(`/event/${e.id}/live/`, 25)]), club = new Map(all.teams.map(t => [t.id, t.short_name])), who = new Map(all.elements.map(x => [x.id, x]));
    const theirs = new Set(), extra = {}, el = {}, why = {};       // theirs: matches where FPL has already added the bonus
    for (const x of V.elements) for (const f of x.explain || []) if (f.stats.some(s => s.identifier === "bonus" && s.points)) theirs.add(f.fixture);
    const matches = F.filter(f => f.kickoff_time).sort((a, b) => a.kickoff_time < b.kickoff_time ? -1 : a.kickoff_time > b.kickoff_time ? 1 : a.id - b.id).map(f => {
      const list = k => { const s = (f.stats || []).find(s => s.identifier === k); return s ? [...s.h, ...s.a].map(x => [x.element, x.value]) : []; }, st = f.finished || f.finished_provisional ? 2 : f.started ? 1 : 0;
      const b = theirs.has(f.id) ? Object.fromEntries(list("bonus")) : bonus(list("bps")); if (st && !theirs.has(f.id)) for (const i in b) extra[i] = (extra[i] || 0) + b[i];
      return { id: f.id, ko: f.kickoff_time, h: club.get(f.team_h), a: club.get(f.team_a), st, ...(st ? { hs: f.team_h_score || 0, as: f.team_a_score || 0, min: f.minutes, sure: theirs.has(f.id), b: Object.entries(b).map(([i, v]) => [+i, v]).sort((x, y) => y[1] - x[1]), g: list("goals_scored"), og: list("own_goals") } : {}) };
    });
    for (const x of V.elements) {
      const p = who.get(x.id), s = x.stats, more = extra[x.id] || 0; if (!p) continue; const played = s.played ?? !!(s.minutes || s.yellow_cards || s.red_cards), sum = {};
      el[x.id] = [p.web_name, club.get(p.team), POS[p.element_type] || "MID", s.total_points + more, s.minutes, (s.bonus || 0) + more, played ? 1 : 0]; if (!played) continue;
      for (const f of x.explain || []) for (const q of f.stats) if (q.points) { const o = sum[q.identifier] ??= [0, 0]; o[0] += q.value; o[1] += q.points; } if (more) sum.bonus = [(sum.bonus || [0])[0] + more, (sum.bonus || [0, 0])[1] + more];
      why[x.id] = Object.entries(sum).map(([k, v]) => [k, ...v]);
    }
    res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=60");
    res.status(200).json({ gw: e.id, at: new Date().toISOString(), final: !!(e.finished && e.data_checked), avg: e.average_entry_score || 0, n: e.ranked_count || all.total_players, matches, el, why });
  } catch (x) { fail(res, x, "No gameweek has started yet."); }
};
