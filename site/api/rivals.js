// A mini-league in the gameweek being played: the squads of its first 50 teams, so the page can score them live.
const { get, numbers, fail, current, squad } = require("./_fpl.js");

module.exports = async (req, res) => {
  const q = numbers(req, res, ["id", "gw"], "Give a league ID and a gameweek."); if (!q) return; const [id, gw] = q;
  try {
    await current(gw); const l = await get(`/leagues-classic/${id}/standings/`, 300), late = (l.league.start_event || 1) > 1;      // a league that began later only counts points from then on
    const one = async t => { try { const s = squad(await get(`/entry/${t.entry}/event/${gw}/picks/`, 1800)); return { id: t.entry, name: t.entry_name, who: t.player_name, last: t.last_rank, ...s, ...(late ? { t: t.total - t.event_total + s.cost } : {}) }; } catch (x) { if (x.status === 404) return null; throw x; } };
    const teams = (await Promise.all(l.standings.results.map(one))).filter(Boolean); res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=1800");
    res.status(200).json({ id, gw, name: l.league.name, more: !!l.standings.has_next, teams });
  } catch (x) { fail(res, x, "That league isn't available for this gameweek."); }
};
