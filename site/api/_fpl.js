// Shared by the lookup functions. Files starting with an underscore are not served as pages by Vercel.
const BASE = "https://fantasy.premierleague.com/api";
exports.get = async p => { const r = await fetch(BASE + p, { headers: { "User-Agent": "Mozilla/5.0" } }); if (!r.ok) throw Object.assign(new Error("FPL replied " + r.status), { status: r.status }); return r.json(); };
exports.teamId = (req, res) => { const id = String((req.query && req.query.id) || ""); if (/^\d{1,9}$/.test(id)) return id; res.status(400).json({ error: "A team ID is a number, like 1234567." }); return null; };
exports.fail = (res, x) => res.status(x.status === 404 ? 404 : 502).json({ error: x.status === 404 ? "No FPL team has that ID." : "FPL isn't answering right now. It closes for updates around each deadline, so try again later." });
