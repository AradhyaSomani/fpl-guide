// A second way in to every lookup. FPL refuses some of the servers these functions run on, sometimes for minutes, and each function has its own.
// So when one is refused, the page asks here instead: /api/spare?of=team&id=1234567 gives the same answer as /api/team?id=1234567.
const WAYS = { team: require("./team.js"), history: require("./history.js"), matches: require("./matches.js"), live: require("./live.js"), squad: require("./squad.js"), rivals: require("./rivals.js"), field: require("./field.js") };

module.exports = (req, res) => {
  const { of, ...query } = req.query || {}, way = typeof of === "string" && Object.hasOwn(WAYS, of) && WAYS[of];
  if (!way) { res.setHeader("Cache-Control", "no-store"); return res.status(400).json({ error: "There's no lookup with that name." }); }
  return way({ method: req.method, query }, res);
};
