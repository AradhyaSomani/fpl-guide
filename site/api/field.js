// A sample of teams from the whole overall table, best to worst, which the live rank is estimated from. Squads can't change after the deadline, so
// one answer lasts the gameweek. It comes in 4 parts, each about 100 questions to FPL.
const { get, numbers, fail, current, squad } = require("./_fpl.js");
const PARTS = 4, PAGES = 32, EACH = 10, edge = (j, N) => N * Math.pow(j / PAGES, 2.5);      // more pages near the top, where most visitors are and places are closest

module.exports = async (req, res) => {
  const q = numbers(req, res, ["gw", "part"], "Give a gameweek and a part from 0 to 3."); if (!q || q[1] >= PARTS) return q && res.status(400).json({ error: "Give a part from 0 to 3." }); const [gw, part] = q, stop = Date.now() + 18000;
  try {
    const { all, e } = await current(gw), N = e.ranked_count || all.total_players, teams = [], known = [], skip = () => null;
    await Promise.all([...Array(PAGES).keys()].filter(j => j % PARTS === part).map(async j => {
      const at = Math.max(1, Math.ceil(edge(j + .5, N) / 50)), L = await get(`/leagues-classic/314/standings/?page_standings=${at}`, 300, 3).catch(skip); if (!L) return; const S = L.standings.results.filter((_, i) => i % (50 / EACH) === 2);
      const got = (await Promise.all(S.map((t, i) => Date.now() > stop ? null : Promise.all([get(`/entry/${t.entry}/event/${gw}/picks/`, 600, 2).then(squad), i % 3 ? null : get(`/entry/${t.entry}/history/`, 60, 2).catch(skip)]).catch(skip)))).filter(Boolean);
      for (const [s, h] of got) { teams.push([Math.round((edge(j + 1, N) - edge(j, N)) / got.length), s.t, s.cost, s.chip, s.c, s.v, s.ids]); const w = h && h.current.filter(w => w.event < gw).pop(); if (w && w.overall_rank) known.push([w.total_points, w.overall_rank]); }
    }));
    if (teams.length < 40) throw Object.assign(new Error("Too few teams answered for the live rank."), { status: 503 });
    res.setHeader("Cache-Control", "s-maxage=86400, stale-while-revalidate=86400"); res.status(200).json({ gw, n: N, teams, known });
  } catch (x) { fail(res, x, "That gameweek isn't being played."); }
};
