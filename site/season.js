/* Looks back over a team's season: weekly results, captains, chips, transfers and how each one worked out. */
(function (root) {
  const CHIP = { wildcard: "Wildcard", freehit: "Free Hit", bboost: "Bench Boost", "3xc": "Triple Captain" };
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  function study(S, R) {
    const pt = (i, g) => (R.players[i] && R.players[i].x[g - 1]) || 0, last = S.weeks[S.weeks.length - 1].gw; let real = null; const trans = [];
    const weeks = S.weeks.map(w => {
      const xi = w.picks.slice(0, 11).map(p => p[0]), k = w.chip === "3xc" ? 3 : 2, chosen = w.picks.find(p => p[2] === 1)[0], eff = w.picks.find(p => p[1] >= 2), extra = eff ? pt(eff[0], w.gw) * (eff[1] - 1) : 0, best = [...xi].sort((a, b) => pt(b, w.gw) - pt(a, w.gw))[0];
      const ids = w.picks.map(p => p[0]), mv = [];
      if (w.chip !== "freehit") { if (real) { const outs = real.filter(i => !ids.includes(i)), ins = ids.filter(i => !real.includes(i)); for (const o of outs) { const j = ins.findIndex(i => R.players[i] && R.players[o] && R.players[i].p === R.players[o].p); if (j >= 0) mv.push({ gw: w.gw, out: o, in: ins.splice(j, 1)[0], wc: w.chip === "wildcard" }); } } real = ids; }
      trans.push(...mv);
      return { ...w, avg: R.avg[w.gw - 1], chosen, eff: eff ? eff[0] : null, extra, best, bestExtra: pt(best, w.gw) * (k - 1), mv, benchPts: w.chip === "bboost" ? sum(w.picks.slice(11), p => pt(p[0], w.gw)) : 0 };
    });
    for (const t of trans) {           // compare the two players for as long as the new one stayed
      let end = last; for (const w of weeks) if (w.gw > t.gw && w.chip !== "freehit" && !w.picks.some(p => p[0] === t.in)) { end = w.gw - 1; break; }
      const g = weeks.filter(w => w.gw >= t.gw && w.gw <= end && w.chip !== "freehit").map(w => w.gw); t.end = end; t.now = end === last; t.net = sum(g, x => pt(t.in, x) - pt(t.out, x)); t.n = g.length;
    }
    const caps = {}; for (const w of weeks) { const c = caps[w.chosen] ??= { id: w.chosen, n: 0, pts: 0 }; c.n++; c.pts += pt(w.chosen, w.gw); }
    return { weeks, trans, caps: Object.values(caps).sort((a, b) => b.n - a.n || b.pts - a.pts), pt, last };
  }

  /* The newest gameweek may be missing from the saved results until the live scores arrive. Until then only its total and rank are used. */
  function draw(el, S, R, ctx) {
    const L = S.weeks[S.weeks.length - 1]; S = { ...S, weeks: S.weeks.filter(w => R.avg[w.gw - 1] != null) }; if (!S.weeks.length) { el.innerHTML = "<h2>Your season</h2><p>Your first gameweek is still being played.</p>"; return null; }
    const { esc, log, open } = ctx, Z = study(S, R), W = Z.weeks, nm = i => esc(R.players[i] ? R.players[i].n : "Unknown"), n = v => Number(v).toLocaleString(), sg = v => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v), top = [...W].sort((a, b) => b.pts - a.pts)[0], hits = sum(W, w => w.hit), extra = sum(W, w => w.extra), could = sum(W, w => w.bestExtra), beat = W.filter(w => w.pts > w.avg).length, plans = W.some(w => log[w.gw]);
    const chips = W.filter(w => w.chip), li = (a, b, c) => `<div class="li"><div><strong>${a}</strong><small>${b}</small></div><div class="n">${c}</div></div>`, tr = Z.trans.slice().reverse(), row = t => li(`${nm(t.out)} to ${nm(t.in)}`, `GW${t.gw}${t.wc ? ", Wildcard" : ""}, compared over ${t.n} gameweek${t.n === 1 ? "" : "s"}${t.now ? " so far" : ", then sold"}`, sg(t.net));
    const chipLine = w => w.chip === "bboost" ? `Your bench scored ${w.benchPts}` : w.chip === "3xc" ? `${nm(w.chosen)} scored ${Z.pt(w.chosen, w.gw)}, so the chip added ${w.eff ? Z.pt(w.eff, w.gw) : 0}` : `${w.pts} points, the average was ${w.avg}`;
    el.innerHTML = `<h2>Your season</h2><div class="figs"><div><b>${n(L.total)}</b>points</div><div><b>${n(L.rank)}</b>overall rank</div><div><b>${beat} of ${W.length}</b>weeks above average</div><div><b>${top.pts}</b>best week, GW${top.gw}</div><div><b>${sum(W, w => w.chip === "bboost" ? 0 : w.bench)}</b>points left on the bench</div><div><b>${hits}</b>points spent on hits</div></div>
<div class="two"><div><h3>Points each gameweek</h3><p class="key"><i class="kb"></i>You <i class="ka"></i>FPL average</p><div class="chart" id="c-pts"></div></div><div><h3>Overall rank</h3><p class="key">Higher on the chart is better</p><div class="chart" id="c-rank"></div></div></div>
<div class="two"><div><h3>Captains</h3><p>Your captains added ${extra} points. Picking your best starter every week would have added ${could}.</p>${Z.caps.map(c => li(nm(c.id), `Captain ${c.n} time${c.n > 1 ? "s" : ""}`, (c.pts / c.n).toFixed(1) + " avg")).join("")}</div>
<div><h3>Chips</h3>${chips.map(w => li(CHIP[w.chip] || esc(w.chip), `GW${w.gw}. ${chipLine(w)}.`, w.pts)).join("") || "<p>No chips played yet.</p>"}${S.past.length ? `<h3>Past seasons</h3>${S.past.slice(-5).reverse().map(p => li(esc(p.season), `Finished ${n(p.rank)}`, n(p.pts))).join("")}` : ""}</div></div>
<h3>Transfers</h3><p>What the new player scored minus what the old one did, for as long as you kept them.</p><div class="cols">${tr.slice(0, 8).map(row).join("")}</div>${tr.length > 8 ? `<details><summary>Show all ${tr.length} transfers</summary><div class="cols">${tr.slice(8).map(row).join("")}</div></details>` : ""}
<h3>Every gameweek</h3><div class="scroll"><table><tr><th class="name">GW</th><th>Points</th><th>Average</th><th>Overall rank</th><th>Captain</th><th>Best option</th><th>Chip</th><th>Transfers</th><th>Bench</th>${plans ? "<th>Planned</th>" : ""}</tr>${W.slice().reverse().map(w => `<tr><td class="name"><button type="button" class="lk" data-p="${w.gw}">GW${w.gw}</button></td><td><b>${w.pts}</b></td><td>${w.avg}</td><td>${n(w.rank)}</td><td>${nm(w.chosen)} ${Z.pt(w.chosen, w.gw)}</td><td>${nm(w.best)} ${Z.pt(w.best, w.gw)}</td><td>${CHIP[w.chip] || ""}</td><td>${w.moves || 0}${w.hit ? ` (−${w.hit})` : ""}</td><td>${w.bench < 0 ? "−" + -w.bench : w.bench}</td>${plans ? `<td>${log[w.gw] ? Number(log[w.gw].x).toFixed(1) : ""}</td>` : ""}</tr>`).join("")}</table></div>`;
    el.onclick = e => { const b = e.target.closest("[data-p]"); if (b) open(+b.dataset.p); };
    const tip = (box, x, html) => { let t = box.querySelector(".tip"); if (!t) { t = document.createElement("div"); t.className = "tip"; box.append(t); } t.innerHTML = html; t.hidden = false; const w = box.clientWidth; t.style.left = Math.max(0, Math.min(w - t.offsetWidth, x - t.offsetWidth / 2)) + "px"; };
    const base = (box, H) => { const w = box.clientWidth; return { w, H, l: 34, r: 8, t: 20, b: 24, step: (w - 42) / W.length }; };
    const wire = (box, g, html) => { const s = box.querySelector("svg"), at = e => Math.max(0, Math.min(W.length - 1, Math.floor((e.clientX - s.getBoundingClientRect().left - g.l) / g.step))), hair = s.querySelector(".hair"); s.onpointermove = e => { const i = at(e), x = g.l + g.step * (i + .5); hair.setAttribute("x1", x); hair.setAttribute("x2", x); hair.style.opacity = 1; tip(box, x, html(W[i])); }; s.onpointerleave = () => { hair.style.opacity = 0; const t = box.querySelector(".tip"); if (t) t.hidden = true; }; s.onclick = e => open(W[at(e)].gw); };
    const xl = g => W.map((w, i) => g.step < 24 && i % 2 !== (W.length - 1) % 2 ? "" : `<text x="${g.l + g.step * (i + .5)}" y="${g.H - 6}" text-anchor="middle">${w.gw}</text>`).join("");
    function charts() {
      const a = el.querySelector("#c-pts"), b = el.querySelector("#c-rank"); if (!a || !a.clientWidth) return;
      let g = base(a, 220), mx = Math.ceil(Math.max(...W.map(w => Math.max(w.pts, w.avg))) / 20) * 20, y = v => g.H - g.b - (g.H - g.b - g.t) * v / mx, bw = Math.min(24, g.step - 2);
      a.innerHTML = `<svg width="${g.w}" height="${g.H}" role="img" aria-label="Your points and the FPL average for each gameweek. The table below has every number.">${[0, mx / 2, mx].map(v => `<line class="grid" x1="${g.l}" x2="${g.w - g.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${g.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("")}<line class="hair" y1="${g.t}" y2="${g.H - g.b}"/>${W.map((w, i) => { const x = g.l + g.step * (i + .5) - bw / 2, h = y(0) - y(w.pts), q = Math.min(4, bw / 2, h); return `<path class="bar" d="M${x} ${y(0)}v${-(h - q)}q0 ${-q} ${q} ${-q}h${bw - 2 * q}q${q} 0 ${q} ${q}v${h - q}z"/><line class="av" x1="${x - 1}" x2="${x + bw + 1}" y1="${y(w.avg)}" y2="${y(w.avg)}"/>${w === top || i === W.length - 1 ? `<text class="lb" x="${x + bw / 2}" y="${y(Math.max(w.pts, w.avg)) - 6}" text-anchor="middle">${w.pts}</text>` : ""}`; }).join("")}${xl(g)}</svg>`;
      wire(a, g, w => `<b>GW${w.gw}: ${w.pts} points</b><br>Average ${w.avg}<br>Captain ${nm(w.chosen)}, ${Z.pt(w.chosen, w.gw)}${w.chip ? `<br>${CHIP[w.chip]}` : ""}`);
      g = base(b, 220); g.l = 44; g.step = (g.w - g.l - g.r) / W.length; const rk = W.map(w => w.rank), hi = Math.max(...rk) * 1.05, lo = Math.min(...rk) * .9, yy = v => g.t + (g.H - g.b - g.t) * (v - lo) / (hi - lo || 1), sh = v => v >= 1e6 ? (v / 1e6).toFixed(1) + "m" : v >= 1e3 ? Math.round(v / 1e3) + "k" : Math.round(v), P = W.map((w, i) => [g.l + g.step * (i + .5), yy(w.rank)]), bi = rk.indexOf(Math.min(...rk)), li2 = W.length - 1;
      b.innerHTML = `<svg width="${g.w}" height="${g.H}" role="img" aria-label="Your overall rank after each gameweek. The table below has every number.">${[lo, (lo + hi) / 2, hi].map(v => `<line class="grid" x1="${g.l}" x2="${g.w - g.r}" y1="${yy(v)}" y2="${yy(v)}"/><text x="${g.l - 6}" y="${yy(v) + 4}" text-anchor="end">${sh(v)}</text>`).join("")}<line class="hair" y1="${g.t}" y2="${g.H - g.b}"/><polyline class="ln" points="${P.map(p => p.join()).join(" ")}"/>${[...new Set([bi, li2])].map(i => `<circle class="dot" cx="${P[i][0]}" cy="${P[i][1]}" r="5"/><text class="lb" x="${Math.min(P[i][0], g.w - 26)}" y="${P[i][1] - 10}" text-anchor="middle">${sh(rk[i])}</text>`).join("")}${xl(g)}</svg>`;
      wire(b, g, w => `<b>GW${w.gw}: ${n(w.rank)}</b><br>${w.total} points in total`);
    }
    charts(); if (draw.ro) draw.ro.disconnect(); let wd = 0; draw.ro = new ResizeObserver(() => { const c = el.querySelector("#c-pts"); if (c && c.clientWidth !== wd) { wd = c.clientWidth; charts(); } }); draw.ro.observe(el); return Z;
  }
  root.Season = { CHIP, study, draw };
  if (typeof module !== "undefined") module.exports = root.Season;
})(typeof self !== "undefined" ? self : globalThis);
