// Shared by the lookup functions. Files starting with an underscore are not served as pages by Vercel.
const BASE = "https://fantasy.premierleague.com/api";
const wait = ms => new Promise(ok => setTimeout(ok, ms));
let busy = 0; const line = [];                                 // at most 8 questions to FPL at once from one copy of this server, however many visitors there are
const turn = async f => { if (busy >= 8) await new Promise(ok => line.push(ok)); else busy++; try { return await f(); } finally { if (line.length) line.shift()(); else busy--; } };
const kept = new Map(); let failed = 0, downUntil = 0;          // kept: recent answers. After 3 failures in a row, everyone gets a quick "try later" for a few seconds instead of joining the queue
const oops = (status, p) => Object.assign(new Error(`FPL replied ${status} for ${p}`), { status });

/* FPL turns away quick bursts of requests, mostly from hosting companies, so a refusal is tried again after a short, growing pause. */
async function ask(p, tries) {
  const stop = Date.now() + 9000;
  for (let n = 1; ; n++) {
    if (Date.now() < downUntil) throw oops(503, p);
    let status = 0; try { const j = await turn(async () => { const r = await fetch(BASE + p, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, signal: AbortSignal.timeout(5000) }); status = r.status; return r.ok ? r.json() : null; }); if (j && typeof j === "object") { failed = 0; return j; } } catch (x) { status = 0; }
    if (status === 404) throw oops(404, p); if (n >= tries || Date.now() > stop) { if (++failed >= 3) { failed = 0; downUntil = Date.now() + 8000; } throw oops(status, p); }
    await wait(250 * 2 ** (n - 1) + Math.random() * 200);
  }
}
/* People asking for the same thing at the same time share one request to FPL. */
exports.get = (p, seconds = 60, tries = 4) => {
  const old = kept.get(p); if (old && old.until > Date.now()) return old.answer;
  if (kept.size > 900) for (const k of [...kept.keys()].slice(0, 450)) kept.delete(k);
  const answer = ask(p, tries); kept.set(p, { answer, until: Date.now() + seconds * 1000 }); answer.catch(() => kept.delete(p)); return answer;
};
/* Only a plain GET with the expected parameters gets through. Anything extra would dodge the shared cache and reach FPL every time. */
exports.allow = (req, res, names) => {
  const no = (code, error) => { res.setHeader("Cache-Control", "no-store"); res.status(code).json({ error }); return false; };
  if (req.method && req.method !== "GET" && req.method !== "HEAD") return no(405, "Only GET works here.");
  return Object.keys(req.query || {}).every(k => names.includes(k)) || no(400, "That address has something extra in it.");
};
exports.numbers = (req, res, names, error) => {
  if (!exports.allow(req, res, names)) return null; const q = req.query || {}; if (names.every(k => typeof q[k] === "string" && /^(0|[1-9]\d{0,7})$/.test(q[k]))) return names.map(k => +q[k]);
  res.setHeader("Cache-Control", "no-store"); res.status(400).json({ error }); return null;
};
exports.teamId = (req, res) => { const a = exports.numbers(req, res, ["id"], "A team ID is a number, like 1234567."); return a && a[0] ? String(a[0]) : a ? (res.setHeader("Cache-Control", "no-store"), res.status(400).json({ error: "A team ID is a number, like 1234567." }), null) : null; };
/* The gameweek being played now, or the last one played. Pass a number to insist on that gameweek, so an answer kept from last week is never mixed up with this one. */
exports.current = async gw => { const all = await exports.get("/bootstrap-static/", 300), e = all.events.find(e => e.is_current); if (!e || (gw && e.id !== gw)) throw oops(404, "/current-gameweek"); return { all, e }; };
/* A team's squad for one gameweek, as short as possible. t: its total before that gameweek. The order is the one it was picked in, before any automatic subs. */
exports.squad = p => {
  const h = p.entry_history, L = [...p.picks].sort((a, b) => a.position - b.position), ids = L.map(x => x.element); if (ids.length !== 15) throw oops(502, "/picks");
  for (const s of [...(p.automatic_subs || [])].reverse()) { const a = ids.indexOf(s.element_in), b = ids.indexOf(s.element_out); if (a >= 0 && b >= 0) [ids[a], ids[b]] = [ids[b], ids[a]]; }
  return { t: h.total_points - h.points + h.event_transfers_cost, cost: h.event_transfers_cost, chip: p.active_chip || "", c: (L.find(x => x.is_captain) || {}).element || 0, v: (L.find(x => x.is_vice_captain) || {}).element || 0, ids };
};
exports.fail = (res, x, missing = "No FPL team has that ID.") => {
  const none = x.status === 404; console.error(x.message); res.setHeader("Cache-Control", none ? "s-maxage=300" : "no-store");
  return res.status(none ? 404 : 502).json({ error: none ? missing : "FPL isn't answering right now. It closes for updates around each deadline, so try again later.", code: x.status || 0 });
};
