// Shared by the lookup functions. Files starting with an underscore are not served as pages by Vercel.
const BASE = "https://fantasy.premierleague.com/api";
const wait = ms => new Promise(ok => setTimeout(ok, ms));
/* FPL turns away quick bursts of requests, mostly from hosting companies, so a refusal is tried again after a short, growing pause. */
exports.get = async (p, tries = 5) => {
  for (let n = 1; ; n++) {
    let r = null; try { r = await fetch(BASE + p, { headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" } }); if (r.ok) return await r.json(); } catch (x) { r = null; }
    const status = r ? r.status : 0; if (status === 404 || n >= tries) throw Object.assign(new Error(`FPL replied ${status} for ${p}`), { status });
    await wait(250 * 2 ** (n - 1) + Math.random() * 200);
  }
};
exports.teamId = (req, res) => { const id = String((req.query && req.query.id) || ""); if (/^\d{1,9}$/.test(id)) return id; res.status(400).json({ error: "A team ID is a number, like 1234567." }); return null; };
exports.fail = (res, x) => { console.error(x.message); return res.status(x.status === 404 ? 404 : 502).json({ error: x.status === 404 ? "No FPL team has that ID." : "FPL isn't answering right now. It closes for updates around each deadline, so try again later.", code: x.status || 0 }); };
