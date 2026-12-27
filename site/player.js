/* The player card: what the model predicts, the fixtures ahead and the season so far. Builds the text only; app.js decides when to show it. */
(function (root) {
  const POSN = { GKP: "Goalkeeper", DEF: "Defender", MID: "Midfielder", FWD: "Forward" }, sum = a => (a || []).reduce((s, v) => s + (+v || 0), 0), pc = v => Math.round(v * 100) + "%", n2 = v => (+v || 0).toFixed(2);
  const facts = L => `<dl class="facts">${L.filter(Boolean).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;

  /* c: D and R (the data files), fix(team, g) giving that club's matches in gameweek index g, and the page's esc, f1 and shirt. */
  function html(p, c) {
    const { D, R, esc, f1 } = c, gk = p.pos === "GKP", back = gk || p.pos === "DEF", fwd = p.pos === "FWD", next5 = sum(p.x.slice(0, 5));
    const day = m => new Date(m.ko).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }), top = Math.max(6, ...p.x);
    const ahead = D.gws.map((gw, g) => { const F = c.fix(p.team, g); return `<tr><td class="name">GW${gw}</td><td class="l">${F.map(m => `${esc(m.opp)} (${m.home ? "H" : "A"})<br><small>${esc(day(m))}</small>`).join("<br>") || "No match"}</td><td class="pb"><b>${f1(p.x[g])}</b><i style="width:${Math.max(2, Math.min(100, p.x[g] / top * 100))}%"></i></td><td>${F.length ? f1(sum(F.map(m => m.gf))) : ""}</td><td>${F.map(m => pc(Math.exp(-m.ga))).join(", ")}</td></tr>`; }).join("");
    const next = facts([["Minutes", Math.round(p.mins)], !gk && ["Goals (xG)", n2(p.xg)], !gk && ["Assists (xA)", n2(p.xa)], !gk && ["Chances created", n2(p.ch)], gk && ["Saves", f1(p.sv)], !fwd && ["Clean sheet", pc(p.cs)], back && ["Goals conceded", n2(p.xgc)], !gk && ["Defcon chance", pc(p.dc)], ["Bonus", n2(p.bonus)]]);
    return `${p.news ? `<p class="flag">${esc(p.news)}</p>` : ""}${training(p.tr, p, c)}` + facts([[`Gameweek ${D.gw} prediction`, `${f1(p.x[0])} pts`], ["Next 5 gameweeks", `${f1(next5)} pts`], ["Price", `£${f1(p.price)}m`], ["Owned by", `${f1(p.own)}%`]]).replace("facts", "facts big") + (c.extra || "") +
      `<h3>Fixtures ahead</h3><div class="scroll"><table><tr><th class="name">Week</th><th class="l">Match</th><th>Points</th><th>Team goals</th><th>Clean sheet</th></tr>${ahead}</table></div><p class="note">All predicted by the model. Team goals and clean sheet are for ${esc(c.club)}.</p>` +
      `<h3>What the model ${D.detail < D.gw ? "expected" : "expects"} in gameweek ${D.detail}</h3>${next}` + season(p, c, { gk, fwd });
  }
  /* Training news the prediction knows about. A missed session only counts when FPL has no flag of its own. */
  function training(t, p, { esc }) {
    if (!t) return ""; const missed = t.s === "missed", day = new Date(t.date).toLocaleDateString([], { day: "numeric", month: "short" });
    return `<p class="${missed ? "flag" : "note"}">${missed ? `Missed training${p.st === "a" ? ", so this prediction takes 75% as the chance of being available" : ""}` : "Back in training"}. <small>${/^https:\/\//.test(t.url) ? `<a href="${esc(t.url)}" rel="noopener">${esc(t.title)}</a>` : esc(t.title)}, ${day}</small></p>`;
  }
  function season(p, c, { gk, fwd }) {
    const { D, R, esc, f1 } = c, q = R && R.players[p.id]; if (!q) return ""; const s = q.s, full = s && q.m, at = (k, i) => q[k] && q[k][i] != null ? q[k][i] : null, show = (k, i, f = v => v) => at(k, i) === null ? "" : f(+at(k, i));
    const rows = q.x.map((x, i) => x === null ? "" : `<tr><td class="name">GW${i + 1}</td><td class="l">${esc((R.fx[q.t] || [])[i] || "")}</td>${full ? `<td>${show("m", i)}</td><td>${show("g", i)}</td><td>${show("a", i)}</td><td>${show("e", i, n2)}</td><td>${show("k", i, n2)}</td>` : ""}<td><b>${+x}</b></td></tr>`).filter(Boolean).reverse();
    const table = L => `<div class="scroll"><table><tr><th class="name">Week</th><th class="l">Match</th>${full ? '<th>Mins</th><th title="Goals">G</th><th title="Assists">A</th><th>xG</th><th>xA</th>' : ""}<th>Points</th></tr>${L.join("")}</table></div>`;
    return `<h3>This season</h3>` + facts([["Points", p.pts], ["Average, last 5", f1(p.form)], ...(full ? [["Starts", +s.st], ["Minutes", sum(q.m).toLocaleString()], !gk && ["Goals", sum(q.g)], ["Assists", sum(q.a)], !gk && ["xG", n2(sum(q.e))], !gk && ["xA", n2(sum(q.k))], !fwd && ["Clean sheets", +s.cs], gk && ["Saves", +s.sv], gk && ["Goals conceded", +s.gc], !gk && ["Defcon matches", +s.dc], ["Bonus", +s.b], ["Cards", `${+s.yc} yellow${+s.rc ? `, ${+s.rc} red` : ""}`]] : [])]) +
      (rows.length ? table(rows.slice(0, 5)) + (rows.length > 5 ? `<details><summary>Earlier gameweeks</summary>${table(rows.slice(5))}</details>` : "") : "<p>No matches in the squad yet.</p>");
  }
  const api = { html, POSN }; if (typeof module !== "undefined") module.exports = api; else root.Player = api;
})(typeof self !== "undefined" ? self : this);
