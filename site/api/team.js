// Team ID lookup. FPL's public pages can't be read from a browser on another site, so this small server function
// (Vercel's /api format, no login needed) reads them and returns just what the planner uses.
const { get, teamId, fail } = require("./_fpl.js");

// Free transfers now, rebuilt from the season so far: one more each gameweek, up to 5, unchanged by a Wildcard or Free Hit.
function freeTransfers(h) {
  const chip = Object.fromEntries((h.chips || []).map(c => [c.event, c.name])); let ft = 1;
  (h.current || []).forEach((w, i) => { if (i === 0 || ["wildcard", "freehit"].includes(chip[w.event])) return; ft = Math.min(5, Math.max(0, ft - w.event_transfers) + 1); });
  return ft;
}

// What FPL pays for each player: the price you paid plus half of any rise, rounded down. Free Hit moves don't count because they were undone.
function sellPrices(ids, transfers, chips, elements) {
  const fh = new Set((chips || []).filter(c => c.name === "freehit").map(c => c.event)), paid = {}, now = new Map(elements.map(e => [e.id, e]));
  [...transfers].sort((a, b) => a.time < b.time ? -1 : 1).forEach(t => { if (!fh.has(t.event)) paid[t.element_in] = t.element_in_cost; });
  return Object.fromEntries(ids.filter(i => now.has(i)).map(i => { const e = now.get(i), c = e.now_cost, b = paid[i] ?? c - e.cost_change_start; return [i, (c > b ? b + Math.floor((c - b) / 2) : c) / 10]; }));
}

module.exports = async (req, res) => {
  const id = teamId(req, res); if (!id) return; res.setHeader("Cache-Control", "s-maxage=300");
  try {
    const [e, h, tr, all] = await Promise.all([get(`/entry/${id}/`), get(`/entry/${id}/history/`), get(`/entry/${id}/transfers/`), get("/bootstrap-static/", 600)]);
    if (!e.current_event) return res.status(404).json({ error: "That team hasn't played a gameweek yet." });
    let ev = e.current_event, p = await get(`/entry/${id}/event/${ev}/picks/`);
    const bank = p.entry_history.bank / 10;
    if (p.active_chip === "freehit" && ev > 1) { p = await get(`/entry/${id}/event/${ev - 1}/picks/`); p.active_chip = null; }   // the real squad returns after a Free Hit
    res.status(200).json({ name: e.name, event: ev, bank, ft: freeTransfers(h), rank: e.summary_overall_rank, chips: h.chips, active_chip: p.active_chip, sell: sellPrices(p.picks.map(x => x.element), tr, h.chips, all.elements), prices: Object.fromEntries(all.elements.map(x => [x.id, x.now_cost])), picks: p.picks });
  } catch (x) {
    fail(res, x);
  }
};
module.exports.freeTransfers = freeTransfers;
module.exports.sellPrices = sellPrices;
