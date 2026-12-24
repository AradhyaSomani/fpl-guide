// Every match of the season: kick-off, score and who scored. The friends league works out its points from this.
const { get, allow, fail } = require("./_fpl.js");

module.exports = async (req, res) => {
  if (!allow(req, res, [])) return;
  try {
    const [all, F] = await Promise.all([get("/bootstrap-static/", 600), get("/fixtures/", 45)]), club = new Map(all.teams.map(t => [t.id, t.short_name]));
    const matches = F.filter(f => f.event && f.kickoff_time).map(f => {
      const goals = (f.stats || []).find(s => s.identifier === "goals_scored"), done = !!(f.finished || f.finished_provisional), on = !!f.started && f.team_h_score !== null;
      return { id: f.code, gw: f.event, ko: f.kickoff_time, h: club.get(f.team_h), a: club.get(f.team_a), ...(on ? { hs: f.team_h_score, as: f.team_a_score, sc: goals ? [...goals.h, ...goals.a].map(g => g.element) : [], done } : {}) };
    });
    res.setHeader("Cache-Control", "s-maxage=60, stale-while-revalidate=600"); res.status(200).json({ matches });
  } catch (x) { fail(res, x); }
};
