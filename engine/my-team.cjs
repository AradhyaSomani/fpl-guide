// Save one team's lookup results to a file: node my-team.cjs <team id> <out.json>
const fs = require("fs"), [, , id, out] = process.argv;
const call = f => new Promise((ok, no) => { let s; const res = { setHeader() {}, status(n) { s = n; return res; }, json: j => s === 200 ? ok(j) : no(new Error(j.error)) }; f({ query: { id } }, res); });
Promise.all([call(require("../site/api/team.js")), call(require("../site/api/history.js"))]).then(([t, season]) => { fs.writeFileSync(out, JSON.stringify({ id: +id, ...t, season })); console.log("saved team", t.name, "with", season.weeks.length, "past gameweeks"); })
  .catch(e => { console.error("team not saved:", e.message); process.exitCode = 1; });
