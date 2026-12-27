/* The front page: what the site does, shown with this week's real predictions. */
(function () {
  const $ = id => document.getElementById(id);
  window.Home = {
    draw(X) {
      const { D, esc, f1, who, fix, by } = X, gw = D.gws[0], b = D.best[gw], l = FPL.lineup(b.squad.map(i => by.get(i)), 0), name = Object.fromEntries(D.teams.map(t => [t.short, t.name]));
      X.pitch($("hm-pitch"), { ...l, bench: [] }, { val: p => p.x[0], show: f1, fx: p => fix(p.team, 0) });
      const top = [...D.players].sort((p, q) => q.x[0] - p.x[0])[0], cheap = D.players.filter(p => p.price <= (p.pos === "MID" || p.pos === "FWD" ? 6 : 5)).sort((p, q) => q.x[0] - p.x[0])[0];
      const now = D.matches.filter(m => m.gw === gw), clean = now.flatMap(m => [[m.h, m.hcs, m.a], [m.a, m.acs, m.h]]).sort((p, q) => q[1] - p[1])[0], tile = (t, v, s) => `<div>${t}<b>${v}</b><small>${s}</small></div>`;
      $("hm-figs").innerHTML = tile("Best captain", who(top), `${f1(top.x[0] * 2)} points as captain, ${esc(fix(top.team, 0))}`) + tile("Best cheap pick", who(cheap), `${f1(cheap.x[0])} points for £${f1(cheap.price)}m, ${esc(fix(cheap.team, 0))}`)
        + (clean ? tile("Likeliest clean sheet", esc(name[clean[0]]), `${Math.round(clean[1] * 100)}% chance against ${esc(name[clean[2]])}`) : "") + tile(`Best XI, gameweek ${gw}`, `${f1(l.pts)} points`, `£${f1(b.cost)}m for all 15 players`);
      $("hm-xi").textContent = `See the best XI for gameweek ${gw}`; $("hm-end").textContent = `Get your team ready for gameweek ${gw}`;
      const weeks = D.gws.slice(0, 6).map(g => [g, D.best[g].xpts]), lo = Math.min(...weeks.map(w => w[1])) - 8, hi = Math.max(...weeks.map(w => w[1]));      // the bars start above zero, so the numbers are printed on them
      $("hm-weeks").innerHTML = weeks.map(([g, v]) => `<div><b>${f1(v)}</b><i style="height:${Math.round((v - lo) / (hi - lo) * 130)}px"></i><small>GW${g}</small></div>`).join("");
      const A = D.accuracy, t = A && A[D.season] && A[D.season]["average points of top-15 picks"]; $("hm-test").hidden = !(t && t.fpl && t.xpts > t.fpl);
      if (t && t.fpl) $("hm-bars").innerHTML = [["This site", t.xpts, "me"], ["FPL's own forecast", t.fpl, ""], ["Recent form", t.form, ""]].map(([n, v, c]) => `<span>${n}</span><div class="${c}" style="width:${v / t.xpts * 100}%">${v.toFixed(2)}</div>`).join("");
      if ($("hm-card")) $("hm-card").innerHTML = now.slice(0, 3).map(m => `<p><span>${X.shirt(m.h)}${esc(name[m.h])}</span><b>${Math.round(m.hg)} – ${Math.round(m.ag)}</b><span>${esc(name[m.a])}${X.shirt(m.a)}</span></p>`).join("");
    }
  };
})();
