// Shared by the lookup functions. Files starting with an underscore are not served as pages by Vercel.
const BASE = "https://fantasy.premierleague.com/api";
const wait = ms => new Promise(ok => setTimeout(ok, ms));
const kept = new Map(); let failed = 0, downUntil = 0;          // kept: recent answers. After 3 failures in a row, everyone gets a quick "try later" for a few seconds instead of joining the queue
const oops = (status, p) => Object.assign(new Error(`FPL replied ${status} for ${p}`), { status });

/* FPL turns away quick bursts of requests, mostly from hosting companies, so a refusal is tried again after a short, growing pause. */
async function ask(p, tries) {
  const stop = Date.now() + 9000;
  for (let n = 1; ; n++) {
    if (Date.now() < downUntil) throw oops(503, p);
    let status = 0; try { const r = await fetch(BASE + p, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" }, signal: AbortSignal.timeout(5000) }); status = r.status; if (r.ok) { const j = await r.json(); if (j && typeof j === "object") { failed = 0; return j; } } } catch (x) { status = 0; }
    if (status === 404) throw oops(404, p); if (n >= tries || Date.now() > stop) { if (++failed >= 3) { failed = 0; downUntil = Date.now() + 8000; } throw oops(status, p); }
    await wait(250 * 2 ** (n - 1) + Math.random() * 200);
  }
}
/* People asking for the same thing at the same time share one request to FPL. */
exports.get = (p, seconds = 60, tries = 4) => {
  const old = kept.get(p); if (old && old.until > Date.now()) return old.answer;
  if (kept.size > 400) for (const k of [...kept.keys()].slice(0, 200)) kept.delete(k);
  const answer = ask(p, tries); kept.set(p, { answer, until: Date.now() + seconds * 1000 }); answer.catch(() => kept.delete(p)); return answer;
};
/* Only a plain GET with the expected parameters gets through. Anything extra would dodge the shared cache and reach FPL every time. */
exports.allow = (req, res, names) => {
  const no = (code, error) => { res.setHeader("Cache-Control", "no-store"); res.status(code).json({ error }); return false; };
  if (req.method && req.method !== "GET" && req.method !== "HEAD") return no(405, "Only GET works here.");
  return Object.keys(req.query || {}).every(k => names.includes(k)) || no(400, "That address has something extra in it.");
};
exports.teamId = (req, res) => {
  if (!exports.allow(req, res, ["id"])) return null; const id = (req.query || {}).id; if (typeof id === "string" && /^[1-9]\d{0,7}$/.test(id)) return id;
  res.setHeader("Cache-Control", "no-store"); res.status(400).json({ error: "A team ID is a number, like 1234567." }); return null;
};
exports.fail = (res, x) => {
  const none = x.status === 404; console.error(x.message); res.setHeader("Cache-Control", none ? "s-maxage=300" : "no-store");
  return res.status(none ? 404 : 502).json({ error: none ? "No FPL team has that ID." : "FPL isn't answering right now. It closes for updates around each deadline, so try again later.", code: x.status || 0 });
};
