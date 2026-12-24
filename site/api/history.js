// A team's season so far: every gameweek's points, rank, squad, captain, chip and transfers, plus past seasons.
const { get, teamId, fail } = require("./_fpl.js");

module.exports = async (req, res) => {
  const id = teamId(req, res); if (!id) return; res.setHeader("Cache-Control", "s-maxage=600, stale-while-revalidate=86400");
  try {
    const h = await get(`/entry/${id}/history/`), picks = [];
    for (let i = 0; i < h.current.length; i += 3) picks.push(...await Promise.all(h.current.slice(i, i + 3).map(w => get(`/entry/${id}/event/${w.event}/picks/`))));   // a few at a time, to be polite to FPL
    const weeks = h.current.map((w, i) => ({
      gw: w.event, pts: w.points, total: w.total_points, rank: w.overall_rank, hit: w.event_transfers_cost, moves: w.event_transfers, bench: w.points_on_bench, bank: w.bank / 10, value: w.value / 10,
      chip: picks[i].active_chip, picks: picks[i].picks.map(p => [p.element, p.multiplier, p.is_captain ? 1 : p.is_vice_captain ? 2 : 0]), subs: picks[i].automatic_subs.map(s => [s.element_in, s.element_out]),
    }));
    res.status(200).json({ weeks, past: h.past.map(s => ({ season: s.season_name, pts: s.total_points, rank: s.rank })) });
  } catch (x) { fail(res, x); }
};
