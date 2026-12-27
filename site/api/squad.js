// One team in the gameweek being played: its squad, where it stood before, FPL's latest rank for it, and its private leagues.
const { get, teamId, fail, current, squad } = require("./_fpl.js");

module.exports = async (req, res) => {
  const id = teamId(req, res); if (!id) return;
  try {
    const { e } = await current(), [t, h, p] = await Promise.all([get(`/entry/${id}/`, 60), get(`/entry/${id}/history/`, 60), get(`/entry/${id}/event/${e.id}/picks/`, 60)]), was = h.current.filter(w => w.event < e.id).pop(), home = ((t.leagues || {}).classic || []).find(l => /^region-/.test(l.short_name || "") && l.entry_rank);
    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=120");
    res.status(200).json({ id: +id, gw: e.id, name: t.name, ...squad(p), r: was ? was.overall_rank : 0, fpl: { total: t.summary_overall_points, rank: t.summary_overall_rank, week: t.summary_event_rank || 0 }, home: home ? { name: home.name, rank: home.entry_rank, was: home.entry_last_rank } : null,
      leagues: ((t.leagues || {}).classic || []).filter(l => l.league_type === "x" && l.scoring === "c").slice(0, 25).map(l => ({ id: l.id, name: l.name, n: l.rank_count })) });
  } catch (x) { fail(res, x); }
};
