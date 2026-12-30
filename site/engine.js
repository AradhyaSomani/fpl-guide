/* Squad logic used by the page: best XI from 15, legal swaps, transfer suggestions, multi-week plan. No page code in here. */
(function (root) {
  const NEED = { GKP: 2, DEF: 5, MID: 5, FWD: 3 }, MIN = { GKP: 1, DEF: 3, MID: 2, FWD: 1 }, ORDER = ["GKP", "DEF", "MID", "FWD"];
  const BENCH = [0.02, 0.2, 0.08, 0.03];              // how often each bench slot ends up counting (keeper first)

  function lineup(squad, g) {                           // g = index into each player's x[]
    const by = { GKP: [], DEF: [], MID: [], FWD: [] };
    for (const p of squad) by[p.pos].push(p);
    for (const k of ORDER) by[k].sort((a, b) => b.x[g] - a.x[g]);
    const xi = [], rest = [];
    for (const k of ORDER) by[k].forEach((p, i) => (i < MIN[k] ? xi : rest).push(p));
    const gk = rest.filter(p => p.pos === "GKP"), out = rest.filter(p => p.pos !== "GKP").sort((a, b) => b.x[g] - a.x[g]);
    xi.push(...out.slice(0, 4));
    const bench = [...gk, ...out.slice(4)];
    xi.sort((a, b) => ORDER.indexOf(a.pos) - ORDER.indexOf(b.pos) || b.x[g] - a.x[g]);
    const top = [...xi].sort((a, b) => b.x[g] - a.x[g]);
    const pts = xi.reduce((s, p) => s + p.x[g], 0) + (top[0] ? top[0].x[g] : 0);
    return { xi, bench, captain: top[0], vice: top[1], pts, benchPts: bench.reduce((s, p) => s + p.x[g], 0), value: pts + bench.reduce((s, p, i) => s + p.x[g] * (BENCH[i] || 0), 0) };
  }

  const HIGH = { GKP: 1, DEF: 5, MID: 5, FWD: 3 };
  /* Can these two swap places? One starter and one sub that keep a legal formation, or two outfield subs changing order. */
  function canSwap(l, a, b) {
    const ax = l.xi.includes(a), bx = l.xi.includes(b); if (a === b || (ax && bx)) return false;
    if (a.pos === "GKP" || b.pos === "GKP") return a.pos === b.pos && ax !== bx;
    if (!ax && !bx) return true;
    const [on, off] = ax ? [a, b] : [b, a], n = k => l.xi.filter(p => p.pos === k).length + (off.pos === k) - (on.pos === k);
    return ORDER.every(k => n(k) >= MIN[k] && n(k) <= HIGH[k]);
  }
  /* The user's own line-up: m = { xi, bench, c, v } as ids. Falls back to the best line-up if it no longer fits the squad. */
  function manual(squad, g, m) {
    const by = new Map(squad.map(p => [p.id, p])), xi = m.xi.map(i => by.get(i)), bench = m.bench.map(i => by.get(i));
    if (xi.length !== 11 || bench.length !== squad.length - 11 || [...xi, ...bench].some(p => !p) || !ORDER.every(k => { const n = xi.filter(p => p.pos === k).length; return n >= MIN[k] && n <= HIGH[k]; })) return null;
    xi.sort((a, b) => ORDER.indexOf(a.pos) - ORDER.indexOf(b.pos)); bench.sort((a, b) => (b.pos === "GKP") - (a.pos === "GKP"));
    const best = [...xi].sort((a, b) => b.x[g] - a.x[g]), captain = xi.find(p => p.id === m.c) || best[0], vice = xi.find(p => p.id === m.v && p !== captain) || best.find(p => p !== captain);
    const pts = xi.reduce((s, p) => s + p.x[g], 0) + captain.x[g], benchPts = bench.reduce((s, p) => s + p.x[g], 0);
    return { xi, bench, captain, vice, pts, benchPts, value: pts, own: true };
  }

  /* The swaps that turn line-up l into the best one for that gameweek, biggest gain first. Made in this order, each one keeps a legal formation. */
  function subs(l, g) {
    const best = lineup([...l.xi, ...l.bench], g), cur = { xi: [...l.xi], bench: [...l.bench] }, out = [];
    for (;;) {
      let top = null;
      for (const on of cur.bench) if (best.xi.includes(on)) for (const off of cur.xi) if (!best.xi.includes(off) && canSwap(cur, on, off)) { const gain = on.x[g] - off.x[g]; if (!top || gain > top.gain) top = { on, off, gain }; }
      if (!top || top.gain < 1e-9) return { best, subs: out };
      cur.xi[cur.xi.indexOf(top.off)] = top.on; cur.bench[cur.bench.indexOf(top.on)] = top.off; out.push(top);
    }
  }

  function check(squad) {
    const e = [];
    for (const k of ORDER) { const n = squad.filter(p => p.pos === k).length; if (n !== NEED[k]) e.push(`${n} of ${NEED[k]} ${k}`); }
    const t = {}; squad.forEach(p => t[p.team] = (t[p.team] || 0) + 1);
    for (const k in t) if (t[k] > 3) e.push(`${t[k]} players from ${k} (limit 3)`);
    if (new Set(squad.map(p => p.id)).size !== squad.length) e.push("a player appears twice");
    return e;
  }

  const DECAY = 0.95;
  /* What a line-up is worth with the chip played that week. Bench Boost: all 15 count in full. Triple Captain: the captain counts once more.
     Free Hit: another squad plays, so this one is worth nothing that week. */
  const chipped = (l, g, chip) => chip === "bb" ? l.pts + l.benchPts : chip === "tc" ? l.value + l.captain.x[g] : chip === "fh" ? 0 : l.value;
  /* chips: { gameweek index: "bb" | "tc" | "fh" | "wc" } */
  function horizon(squad, from, to, chips = {}) { let v = 0; for (let g = from; g < to; g++) v += chipped(lineup(squad, g), g, chips[g]) * DECAY ** (g - from); return v; }

  function pool(players, from, to) {                    // players worth considering: best in each position, overall and per price band
    const s = p => { let v = 0; for (let g = from; g < to; g++) v += p.x[g] * DECAY ** (g - from); return v; }, out = [];
    for (const k of ORDER) {
      const all = players.filter(p => p.pos === k && p.st !== "u").map(p => [s(p), p]).sort((a, b) => b[0] - a[0]), n = k === "GKP" ? 8 : 22, keep = new Set(all.slice(0, n).map(a => a[1]));
      const band = {}; for (const [, p] of all) { const b = Math.floor(p.price * 2); if ((band[b] = (band[b] || 0) + 1) <= 3) keep.add(p); }
      out.push(...keep);
    }
    return out;
  }

  /* Best single and double moves for gameweek index `from`, valued over [from, to). Gains exclude any points hit.
     opt.sell: what FPL pays for each player you own. opt.own: what those players cost to pick again, for a Free Hit, where you never really sold them. */
  function moves(squad, bank, players, from, to, opt = {}) {
    const P = opt.pool || pool(players, from, to), base = horizon(squad, from, to, opt.chips), have = new Set(squad.map(p => p.id)), lock = new Set(opt.lock || []), ban = new Set(opt.ban || []);
    const cnt = {}, sell = p => (opt.sell && opt.sell[p.id]) || p.price, buy = p => (opt.own && opt.own[p.id]) || p.price; squad.forEach(p => cnt[p.team] = (cnt[p.team] || 0) + 1);
    const cand = [], score = p => { let v = 0; for (let g = from; g < to; g++) v += p.x[g]; return v; };
    for (const o of squad) { if (lock.has(o.id)) continue; const so = score(o);
      for (const i of P) if (i.pos === o.pos && !have.has(i.id) && !ban.has(i.id) && (score(i) > so || buy(i) < sell(o))) cand.push({ out: o, in: i, cost: buy(i) - sell(o), d: score(i) - so }); }
    const ok = l => { const c = { ...cnt }; let b = bank; for (const m of l) { c[m.out.team]--; c[m.in.team] = (c[m.in.team] || 0) + 1; b -= m.cost; } return b > -1e-6 && l.every(m => c[m.in.team] <= 3); };
    const apply = l => squad.map(p => { const m = l.find(m => m.out.id === p.id); return m ? m.in : p; });
    const val = l => ({ moves: l, gain: horizon(apply(l), from, to, opt.chips) - base, bank: bank - l.reduce((s, m) => s + m.cost, 0) });
    const one = cand.filter(m => ok([m])).map(m => val([m])).filter(r => r.gain > 0.05).sort((a, b) => b.gain - a.gain);
    let two = [];
    if (opt.double !== false) {
      // pair strong upgrades with each other and with money-raising downgrades
      const up = [...cand].sort((a, b) => b.d - a.d).slice(0, 45), down = cand.filter(m => m.cost < 0).sort((a, b) => (b.d - b.cost * .8) - (a.d - a.cost * .8)).slice(0, 25), L = [...new Set([...up, ...down])], seen = new Set();
      for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
        const l = [L[a], L[b]]; if (l[0].out === l[1].out || l[0].in === l[1].in || !ok(l)) continue;
        const key = [l[0].out.id, l[1].out.id].sort() + "|" + [l[0].in.id, l[1].in.id].sort(); if (seen.has(key)) continue; seen.add(key);
        if (l[0].d + l[1].d > 0) two.push(val(l));
      }
      two = two.filter(r => r.gain > 0.05).sort((a, b) => b.gain - a.gain);
    }
    return { base, one, two, apply };
  }

  /* Second transfers that pay for a first one: a player sold for someone cheaper. `squad` and `bank` are as they stand after the first
     transfer, so the bank is below zero. For each sale it tries the best replacements overall and the best at each price. `most` is the biggest
     sum one sale can free, for when nothing is enough. */
  function fund(squad, bank, players, from, to, opt = {}) {
    const lock = new Set(opt.lock || []), have = new Set(squad.map(p => p.id)), base = opt.base ?? horizon(squad, from, to, opt.chips), sell = p => (opt.sell && opt.sell[p.id]) || p.price, buy = p => (opt.own && opt.own[p.id]) || p.price, out = []; let most = null;
    const S = new Map(), score = p => { if (!S.has(p)) { let v = 0; for (let g = from; g < to; g++) v += p.x[g] * DECAY ** (g - from); S.set(p, v); } return S.get(p); };
    for (const o of squad) {
      if (lock.has(o.id)) continue; const rest = squad.filter(p => p !== o), full = t => rest.filter(p => p.team === t).length >= 3;
      const L = players.filter(p => p.pos === o.pos && !have.has(p.id) && !"uisn".includes(p.st || "a") && buy(p) < sell(o) - 1e-6 && !full(p.team)).sort((a, b) => score(b) - score(a)), band = {}; let n = 0;
      for (const i of L) {
        const free = sell(o) - buy(i), left = bank + free; if (!most || free > most.free) most = { out: o, in: i, free }; if (left < -1e-6) continue;
        const b = Math.floor(buy(i) * 2); if (n++ >= 3 && band[b]) continue; band[b] = 1;
        const sq = rest.concat(i); if (!check(sq).length) out.push({ moves: [{ out: o, in: i }], free, bank: left, gain: horizon(sq, from, to, opt.chips) - base });
      }
    }
    return { list: out.sort((a, b) => b.gain - a.gain), most };
  }

  /* Plan several gameweeks ahead with a beam search, around any chips already placed. ft = free transfers now; each extra costs 4; up to 5 can be saved. */
  function plan(squad, bank, ft, players, weeks, opt = {}) {
    const W = opt.width || 6, P = pool(players, 0, weeks), FTV = 1.2, chips = opt.chips || {};      // a saved transfer is worth roughly this much later
    let beam = [{ squad, bank, ft, score: 0, steps: [] }];
    for (let g = 0; g < weeks; g++) {
      const next = [];
      for (const s of beam) {
        if (chips[g] === "fh") { next.push({ ...s, steps: [...s.steps, { g, moves: [], hit: 0, pts: 0 }] }); continue; }      // transfers made in a Free Hit week are undone after it
        const m = moves(s.squad, s.bank, players, g, weeks, { pool: P, sell: opt.sell, chips }), tries = [{ moves: [], bank: s.bank }, ...m.one.slice(0, 5), ...(s.ft >= 2 || opt.hits ? m.two.slice(0, 5) : [])];
        for (const t of tries) {
          const n = t.moves.length, hit = Math.max(0, n - s.ft) * 4; if (hit && !opt.hits) continue;
          const sq = m.apply(t.moves), l = lineup(sq, g);
          next.push({ squad: sq, bank: t.bank, ft: Math.min(5, Math.max(0, s.ft - n) + 1), score: s.score + (chipped(l, g, chips[g]) * DECAY ** g) - hit, steps: [...s.steps, { g, moves: t.moves.map(x => ({ out: x.out.id, in: x.in.id })), hit, pts: l.pts }] });
        }
      }
      const rank = s => s.score + (g < weeks - 1 ? horizon(s.squad, g + 1, weeks, chips) * DECAY ** (g + 1) : 0) + FTV * Math.min(s.ft, 4) * (g < weeks - 1 ? 1 : .6);
      const seen = new Set(); beam = next.sort((a, b) => rank(b) - rank(a)).filter(s => { const k = s.squad.map(p => p.id).sort().join() + s.ft; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, W);
    }
    const b = beam[0], stay = Array.from({ length: weeks }, (_, g) => lineup(squad, g).pts).reduce((a, x) => a + x, 0);
    return { steps: b.steps, total: b.steps.reduce((s, x) => s + x.pts - x.hit, 0), stay };
  }

  /* Wildcard: keep making the best one or two changes until nothing helps. Returns [{ out, in }] from the starting squad. */
  function wild(squad, bank, players, from, to, sell, chips) {
    let sq = squad, b = bank; const start = new Set(squad.map(p => p.id)), price = {}; squad.forEach(p => price[p.id] = (sell && sell[p.id]) || p.price);
    for (let k = 0; k < 25; k++) {
      const m = moves(sq, b, players, from, to, { sell: price, chips }), best = [m.one[0], m.two[0]].filter(Boolean).sort((x, y) => y.gain - x.gain)[0]; if (!best || best.gain < .1) break;
      sq = m.apply(best.moves); b = best.bank;
    }
    const outs = squad.filter(p => !sq.includes(p)), ins = sq.filter(p => !start.has(p.id));
    return outs.map(o => { const i = ins.findIndex(p => p.pos === o.pos); return { out: o.id, in: ins.splice(i, 1)[0].id }; });
  }

  /* The best 15 for gameweeks [from, to), picked from nothing: one gameweek for a Free Hit, several for a Wildcard. money: what the whole squad may cost.
     own: { id: selling price } for the players already in the team, who cost that instead of today's price. keep: players who have to be in it. seed: another squad worth starting from.
     Points are traded against price at many rates to get starting squads, then the best few are improved one or two swaps at a time. Returns ids, or null if nothing fits the money. */
  function hit(players, from, to, money, own = {}, { keep = [], seed = [], tries = 10, chips } = {}) {
    const cost = p => own[p.id] || p.price, S = new Map(), pts = p => { if (!S.has(p)) { let v = 0; for (let g = from; g < to; g++) v += p.x[g] * DECAY ** (g - from); S.set(p, v / (to - from)); } return S.get(p); };
    const P = [...new Set([...pool(players, from, to), ...players.filter(p => own[p.id])])].filter(p => p.st !== "u" && !keep.includes(p)), total = s => s.reduce((a, p) => a + cost(p), 0), starts = new Map(), value = s => horizon(s, from, to, chips);
    for (let d = 1; d <= 5; d++) for (let m = 2; m <= 5; m++) { const f = 10 - d - m; if (d < MIN.DEF || f < MIN.FWD || f > NEED.FWD) continue;
      for (let r = 0; r <= 3.1; r += .1) {
        const rate = r > 3 ? 99 : r, left = { ...NEED }, xi = { GKP: 1, DEF: d, MID: m, FWD: f }, club = {}, sq = [], add = p => { sq.push(p); left[p.pos]--; club[p.team] = (club[p.team] || 0) + 1; }, opts = P.flatMap(p => [[pts(p) - rate * cost(p), p, 1], [.1 * pts(p) - rate * cost(p), p, 0]]).sort((a, b) => b[0] - a[0]);
        for (const p of keep) { add(p); xi[p.pos]--; }
        for (const start of [1, 0]) for (const [, p, s] of opts) if (s === start && left[p.pos] > 0 && (!start || xi[p.pos] > 0) && (club[p.team] || 0) < 3 && !sq.includes(p)) { add(p); if (start) xi[p.pos]--; }
        if (sq.length === 15 && total(sq) <= money + 1e-6) starts.set(sq.map(p => p.id).sort().join(), sq);
      } }
    let best = null; const by = [...starts.values()].map(s => [value(s), s]).sort((a, b) => b[0] - a[0]).slice(0, tries), lock = keep.map(p => p.id);
    if (seed.length === 15 && total(seed) <= money + 1e-6 && keep.every(p => seed.includes(p))) by.push([value(seed), seed]);
    for (let [v, s] of by) {
      let bank = money - total(s);
      for (let k = 0; k < 30; k++) { const m = moves(s, bank, players, from, to, { pool: P, sell: own, own, lock, chips }), t = [m.one[0], m.two[0]].filter(Boolean).sort((a, b) => b.gain - a.gain)[0]; if (!t) break; s = m.apply(t.moves); bank = t.bank; v += t.gain; }
      if (!best || v > best[0]) best = [v, s];
    }
    return best ? best[1].map(p => p.id) : null;
  }

  /* Read whatever FPL's public pages return for a team: the picks page, or our own /api/team reply. */
  function readTeam(j, byId) {
    const picks = j.picks || (j.team && j.team.picks); if (!Array.isArray(picks) || picks.length < 11) throw new Error("That isn't a team's picks page. It should start with {\"active_chip\"");
    const ids = picks.map(p => +p.element), h = j.entry_history || {};
    return { ids: ids.filter(i => byId.has(i)), missing: ids.filter(i => !byId.has(i)).length, bank: j.bank != null ? +j.bank : (h.bank || 0) / 10, ft: j.ft || null, name: j.name || null, event: j.event || h.event || null, chip: j.active_chip || null, chips: j.chips || null, sell: j.sell || null, rank: j.rank || h.overall_rank || null };
  }
  const api = { NEED, MIN, ORDER, lineup, canSwap, manual, subs, check, horizon, moves, fund, plan, wild, hit, readTeam };
  if (typeof module !== "undefined") module.exports = api; else root.FPL = api;
})(typeof self !== "undefined" ? self : this);
