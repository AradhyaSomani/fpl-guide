"use strict";
{
const $ = i => document.getElementById(i), esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])), f1 = v => (Math.abs(v) < .05 ? 0 : +v).toFixed(1), sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
/* Shirts, drawn from each club's usual colours: body, sleeves, collar and cuffs, stripes. */
const KIT = { ARS: ["#db0f2a", "#fff", "#fff"], AVL: ["#7b1b3a", "#9ccbec", "#9ccbec"], BOU: ["#cf1126", "#cf1126", "#111", "#151515"], BRE: ["#fff", "#d8152a", "#151515", "#d8152a"], BHA: ["#fff", "#1557bd", "#1557bd", "#1557bd"], CHE: ["#1b3fae", "#1b3fae", "#fff"], COV: ["#74bdea", "#74bdea", "#fff"], CRY: ["#1b4fa8", "#1b4fa8", "#fff", "#c8142f"], EVE: ["#14459f", "#14459f", "#fff"], FUL: ["#fff", "#fff", "#151515"], HUL: ["#f5a01a", "#f5a01a", "#151515", "#1b1b1b"], IPS: ["#2453b8", "#fff", "#fff"], LEE: ["#fff", "#fff", "#e8b400"], LIV: ["#bd1020", "#bd1020", "#f3d9a0"], MCI: ["#80c2ec", "#80c2ec", "#fff"], MUN: ["#d0141f", "#d0141f", "#151515"], NEW: ["#fff", "#151515", "#fff", "#151515"], NFO: ["#d1101f", "#d1101f", "#fff"], SUN: ["#fff", "#d8152a", "#151515", "#d8152a"], TOT: ["#fff", "#fff", "#14224f"] };
const shirt = t => {
  const [body, arm, trim, stripe] = KIT[t] || ["#8b9a92", "#8b9a92", "#fff"], up = "M17 3c2 4 16 4 18 0l6 3v38H11V6z", left = "M11 6 2 11l4 12 5-2z", right = "M41 6l9 5-4 12-5-2z";
  return `<svg viewBox="0 0 52 46" aria-hidden="true"><path d="${left}${right}" fill="${arm}"/><path d="${up}" fill="${body}"/>${stripe ? `<path d="M14.5 4.3 17 3l2 1.9V44h-4.5zM24 6h4v38h-4zM37.5 4.3 35 3l-2 1.9V44h4.5z" fill="${stripe}"/>` : ""}<path d="M35 4v40h6V6z" fill="#0002"/><path d="M17 3c2 4 16 4 18 0M6 23l5-2M46 23l-5-2" fill="none" stroke="${trim}" stroke-width="2.2"/><path d="${left}${right}${up}" fill="none" stroke="#0000004d" stroke-width=".8" stroke-linejoin="round"/></svg>`;
};
let D, N, by, W, MINE = null, teamFix = {};
const POSN = { GKP: "Goalkeeper", DEF: "Defender", MID: "Midfielder", FWD: "Forward" }, CHIP = { wc: "Wildcard", fh: "Free Hit", bb: "Bench Boost", tc: "Triple Captain" };
const fix = (t, g) => (teamFix[t + g] || []).map(m => m.opp + (m.home ? " (H)" : " (A)")).join(", ") || "no match";
const near = (p, n) => sum(p.x.slice(0, n), v => v), li = (a, b, n) => `<div class="li"><div><strong>${a}</strong><small>${b}</small></div><div class="n">${n}</div></div>`;
/* Any element with data-player opens that player's card. */
const who = p => `<button type="button" class="nm" data-player="${p.id}">${esc(p.name)}</button>`;
const card = (p, o) => `<${o.btn ? `button type="button" data-id="${p.id}" aria-pressed="${!!o.on}"` : by.has(p.id) ? `button type="button" data-player="${p.id}"` : "div"} class="pl ${o.cls || ""}">${o.cap ? '<i class="c" title="Captain">C</i>' : o.vice ? '<i class="v" title="Vice-captain">V</i>' : ""}${o.warn ? `<i class="w" title="${esc(o.warn)}">!</i>` : ""}${shirt(p.team)}<b>${esc(p.name)}</b><span class="x">${o.text}</span>${o.marks || ""}<small>${esc(o.fx)}</small></${o.btn || by.has(p.id) ? "button" : "div"}>`;
function pitch(el, l, o) {
  const c = p => { const cap = p === l.captain, m = o.mult ? o.mult(p) : cap ? (o.tc ? 3 : 2) : 1; return card(p, { btn: o.btn, on: o.sel === p.id, cap, vice: p === l.vice, warn: p.st && p.st !== "a" ? p.news : "", text: o.text ? o.text(p) : o.show(o.val(p) * m), fx: o.fx(p), marks: o.marks ? o.marks(p) : "", cls: [o.extra ? o.extra(p) : "", o.fresh && o.fresh.has(p.id) ? "new" : "", o.can && o.can(p) ? "can" : ""].join(" ") }); };
  el.innerHTML = FPL.ORDER.map(k => `<div class="line">${l.xi.filter(p => p.pos === k).map(c).join("")}</div>`).join("") + `<div class="line benchl${o.bb ? " boost" : ""}">${l.bench.map(c).join("")}</div>`;
}

const flat = s => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[øœæłđıßð]/g, c => ({ ø: "o", œ: "oe", æ: "ae", ł: "l", đ: "d", ı: "i", ß: "ss", ð: "d" }[c]));

/* ---------- best XI ---------- */
let star = 0;      // the gameweek whose pitch shows the best team with an expensive player who misses the best XI
function drawXI() {
  const g = +$("xi-gw").value, gw = D.gws[g], top = D.best[gw], s = top.star, b = s && star === gw ? s : top, l = FPL.lineup(b.squad.map(i => by.get(i)), g);
  $("xi-title").textContent = `Best XI for gameweek ${gw}`; $("xi-sub").textContent = `${f1(l.pts)} expected points with the captain doubled. The 15 cost £${f1(b.cost)}m, inside the £100m budget.`;
  const out = s && by.get(s.id); $("xi-star").hidden = !out; if (out) { $("xi-why").innerHTML = b === s ? `This is the best team with ${who(out)}. It scores ${f1(top.xpts - s.xpts)} points less than the best XI.` : `${who(out)} is predicted ${f1(out.x[g])} points but costs £${f1(out.price)}m. With less money left for everyone else, the best team with ${esc(out.name)} scores ${f1(s.xpts)}.`; $("xi-swap").textContent = b === s ? "Back to the best XI" : `Show the team with ${out.name}`; $("xi-swap").onclick = () => { star = b === s ? 0 : gw; drawXI(); }; }
  pitch($("xi-pitch"), l, { val: p => p.x[g], show: f1, fx: p => fix(p.team, g) });
  $("xi-caps").innerHTML = [...D.players].sort((a, b) => b.x[g] - a.x[g]).slice(0, 5).map(p => li(who(p), `${p.team}, ${fix(p.team, g)}, owned by ${p.own}%`, f1(p.x[g] * 2))).join("");
  $("xi-news").innerHTML = D.players.filter(p => p.news && p.st !== "u").sort((a, b) => b.own - a.own).slice(0, 5).map(p => li(who(p), `<span class="flag">${esc(p.news)}</span>`, `<small>${p.own}% own</small>`)).join("");
  $("xi-cheap").innerHTML = D.players.filter(p => p.price <= (p.pos === "MID" || p.pos === "FWD" ? 6 : 5)).sort((a, b) => b.x[g] - a.x[g]).slice(0, 5).map(p => li(who(p), `${POSN[p.pos]}, ${p.team}, £${f1(p.price)}m, ${fix(p.team, g)}`, f1(p.x[g]))).join("");
}

/* ---------- my team and planner ---------- */
const blank = () => ({ id: null, ids: [], bank: 0, ft: 1, moves: [], chips: {}, lines: {}, fh: {}, draft: {}, sell: {}, used: [], log: {}, g: 0, name: null, event: null, example: true });
let liveKey = "", T = blank(), past = [], sel = null, back = null, SE = null, SEASON = null, R = null, query = "", sugg = [];
const APICHIP = { wildcard: "wc", freehit: "fh", bboost: "bb", "3xc": "tc" }, half = gw => gw <= 19 ? 1 : 2;      // one set of chips up to GW19, another from GW20
const say = t => $("team-msg").textContent = t, r1 = v => Math.round(v * 10) / 10;

/* What gets saved uses real gameweek numbers, so a plan still lines up after the season moves on. */
function pack() {
  const gw = o => Object.fromEntries(Object.entries(o).map(([g, v]) => [D.gws[g], v]));
  return { v: 2, id: T.id, name: T.name, event: T.event, ids: T.ids, bank: T.bank, ft: T.ft, sell: T.sell, used: T.used, moves: T.moves.map(m => ({ gw: D.gws[m.g], out: m.out, in: m.in, ...(m.done ? { done: true, cost: m.cost, paid: m.paid } : {}) })), chips: gw(T.chips), lines: gw(T.lines), fh: gw(T.fh), draft: gw(T.draft), log: T.log };
}
/* Saved plans come back from storage the person controls, so nothing in them is trusted: anything odd is dropped rather than shown. */
function unpack(o) {
  const obj = v => v && typeof v === "object" && !Array.isArray(v) ? v : {}, arr = v => Array.isArray(v) ? v : [], num = (v, lo, hi, or) => typeof v === "number" && v >= lo && v <= hi ? v : or, gwOk = g => Number.isInteger(+g) && +g >= 1 && +g <= 38, known = i => by.has(i), full = L => arr(L).length === 15 && new Set(L).size === 15 && L.every(known) && Object.entries(FPL.NEED).every(([k, n]) => L.filter(i => by.get(i).pos === k).length === n), text = v => typeof v === "string" ? v.slice(0, 60) : null;
  if (!o || o.example || !full(o.ids)) return null;
  const ix = g => D.gws.indexOf(+g), keepG = (x, ok) => Object.fromEntries(Object.entries(obj(x)).map(([g, v]) => [ix(g), v]).filter(([g, v]) => g >= 0 && g < W && ok(v))), first = num(o.gw, 1, 38, D.gw);
  const swaps = arr(o.moves).filter(m => m && known(m.in) && known(m.out) && by.get(m.in).pos === by.get(m.out).pos), facts = m => m.done === true ? { done: true, cost: num(m.cost, -20, 20, 0), paid: num(m.paid, 1, 30, by.get(m.in).price) } : {};
  const moves = swaps.map(m => ({ g: o.v === 2 ? ix(m.gw) : ix(first + m.g), out: m.out, in: m.in, ...(m.gw === D.gw ? facts(m) : {}) })).filter(m => m.g >= 0 && m.g < W).slice(0, 90);
  /* Transfers saved as made in a gameweek that has since passed are part of the squad now, even if FPL can't be reached to confirm it. */
  const ids = [...o.ids], paid = {}; let bank = num(o.bank, 0, 100, 0);
  for (const m of swaps) if (m.done === true && gwOk(m.gw) && m.gw < D.gw && m.gw > num(o.event, 1, 38, 0) && obj(o.chips)[m.gw] !== "fh" && ids.includes(m.out) && !ids.includes(m.in)) { const f = facts(m); ids[ids.indexOf(m.out)] = m.in; bank = Math.max(0, r1(bank - f.cost)); paid[m.in] = f.paid; }
  const line = L => L && arr(L.xi).length === 11 && arr(L.bench).length === 4 && [...L.xi, ...L.bench].every(known);
  const log = Object.fromEntries(Object.entries(obj(o.log)).filter(([g, v]) => gwOk(g) && v && Number.isFinite(v.x)).map(([g, v]) => [g, { x: v.x, c: num(v.c, 1, 1e6, 0), moves: arr(v.moves).filter(m => Array.isArray(m) && m.length === 2 && m.every(Number.isInteger)).slice(0, 15), chip: CHIP[v.chip] ? v.chip : "" }]));
  const id = /^[1-9]\d{0,7}$/.test(String(o.id)) && typeof o.id !== "object" ? String(o.id) : null;
  return { ...blank(), id, name: text(o.name), event: num(o.event, 1, 38, null), ids, bank, ft: Math.round(num(o.ft, 1, 5, 1)), sell: { ...Object.fromEntries(Object.entries(obj(o.sell)).filter(([i, v]) => known(+i) && num(v, 1, 30, 0))), ...paid }, used: arr(o.used).filter(u => u && CHIP[u.c] && gwOk(u.gw)).map(u => ({ c: u.c, gw: +u.gw })).slice(0, 10), moves, chips: o.v === 2 ? keepG(o.chips, c => typeof c === "string" && CHIP[c]) : {}, lines: keepG(o.lines, line), fh: Object.fromEntries(Object.entries(keepG(o.fh, v => v && full(v.ids))).map(([g, v]) => [g, { ids: v.ids, line: line(v.line) ? v.line : null }])), draft: keepG(o.draft, v => arr(v).length < 15 && Array.isArray(v) && new Set(v).size === v.length && v.every(known) && Object.entries(FPL.NEED).every(([k, n]) => v.filter(i => by.get(i).pos === k).length <= n)), log, example: false };
}
/* The data files are rebuilt every day from other people's sources. If one ever arrives damaged, show a message instead of a broken or unsafe page. */
const sound = d => Array.isArray(d.gws) && d.gws.length && d.players.length > 200 && d.teams.length === 20 && d.teams.every(t => /^[A-Z]{3}$/.test(t.short)) && (c => d.players.every(p => Number.isInteger(p.id) && c.has(p.team) && FPL.NEED[p.pos] && p.x.length === d.gws.length && [...p.x, p.price, p.own].every(Number.isFinite)) && d.matches.every(m => c.has(m.h) && c.has(m.a)))(new Set(d.teams.map(t => t.short)));
/* The files are rebuilt once a day, so after a deadline they can still start with the gameweek that has just begun. Drop it: only gameweeks you can still change are worth planning. */
function ahead(d) {
  d.detail = d.gw; d.wc = [d.gws[0], d.gws[Math.min(5, d.gws.length - 1)]];       // the gameweeks the per-match details and the wildcard squad were worked out for
  const k = d.gws.findIndex(g => !(Date.parse(d.deadlines[g]) <= Date.now())); if (k < 1) return d;
  d.gws = d.gws.slice(k); d.gw = d.gws[0]; for (const p of d.players) p.x = p.x.slice(k); d.matches = d.matches.filter(m => m.gw >= d.gw); return d;
}
function keep() {
  if (T.example) return; const r = replay()[0];
  if (!(Date.now() >= Date.parse(D.deadlines[D.gw]))) T.log[D.gw] = { x: r1(r.pts), c: r.l.captain.id, moves: [...r.made, ...r.moves].map(m => [m.out, m.in]), chip: r.chip };      // the plan as it stands; it freezes at the deadline
  Store.save(pack());
}
const snap = () => JSON.stringify(T);
const edit = fn => { past.push(snap()); if (past.length > 60) past.shift(); fn(); keep(); drawTeam(); };
function example() {                                        // most-owned legal squad under £100m
  const s = [], t = {}; let c = 0;
  for (const p of [...D.players].filter(p => p.st === "a").sort((a, b) => b.own - a.own)) { const left = 14 - s.length; if (s.filter(q => q.pos === p.pos).length < FPL.NEED[p.pos] && (t[p.team] || 0) < 3 && c + p.price + left * 4.6 <= 100) { s.push(p); c += p.price; t[p.team] = (t[p.team] || 0) + 1; } }
  return { ids: s.map(p => p.id), bank: Math.round((100 - c) * 10) / 10 };
}
/* Two kinds of transfer sit in T.moves: planned ones, and ones marked done because the user has made them on FPL (next gameweek only).
   Done ones come first, keep the money they really cost, and stay put when the plan is changed or cleared. */
const made = () => T.moves.filter(m => m.done);
const sells = () => ({ ...T.sell, ...Object.fromEntries(made().map(m => { const now = by.get(m.in).price; return [m.in, now > m.paid ? m.paid + Math.floor(Math.round((now - m.paid) * 10) / 2) / 10 : now]; })) });
const worth = p => sells()[p.id] || p.price;                  // what FPL pays you for a player you own
/* A Free Hit week plays its own 15. T.fh holds one once the user has touched it: { ids, line }. Until then the page shows the model's best squad for the money they have,
   which is what their players sell for plus the bank. Players they already own cost their selling price. */
const HITS = new Map();
function modelHit(g, money, own) {
  const k = `${g}|${money}|${JSON.stringify(own)}`; if (!HITS.has(k)) { const seed = D.best[D.gws[g]].squad.map(i => by.get(i)); HITS.set(k, (FPL.hit(D.players, g, g + 1, money, own, { seed }) || seed.map(p => p.id)).map(i => by.get(i))); } return HITS.get(k);
}
const hold = r => T.fh[r.g] ||= { ids: r.squad.map(p => p.id), line: null };
/* What a player costs to bring in, what one frees up when they go, and the weeks a change is judged on. A Free Hit only looks at its own gameweek. */
const price = (r, p) => (r.own && r.own[p.id]) || p.price, gets = (r, p) => r.own ? price(r, p) : worth(p);
const view = r => r.own ? { to: r.g + 1, chips: {}, sell: r.own, own: r.own } : { to: Math.min(D.gws.length, r.g + 5), chips: T.chips, sell: sells() };
/* Free Hit and Wildcard squads can be emptied and picked again. T.draft holds the ids picked so far for a gameweek; until there are 15, the squad from before still counts everywhere else. */
const anew = r => r.chip === "fh" || r.chip === "wc";
/* What the whole new squad may cost, and what players already owned cost: their selling price, because you'd never really have sold them. */
const purse = r => r.own ? { own: r.own, money: r.money } : { own: Object.fromEntries(r.start.map(p => [p.id, worth(p)])), money: r1(r.cash + sum(r.start, worth)) };
function become(r, ids) {
  if (r.own) T.fh[r.g] = { ids, line: null };
  else {
    const start = r.start.map(p => p.id), ins = ids.filter(i => !start.includes(i)); T.moves = T.moves.filter(m => m.g !== r.g || m.done); delete T.lines[r.g];
    T.moves.push(...start.filter(i => !ids.includes(i)).map(o => ({ g: r.g, out: o, in: ins.splice(ins.findIndex(i => by.get(i).pos === by.get(o).pos), 1)[0] })));
  }
  delete T.draft[r.g];
}
/* The squad being picked, with a check for each player: does their club still have room, and would there be enough left for the cheapest players in every other empty spot? */
function draftOf(r) {
  const ids = T.draft[r.g]; if (!ids || !anew(r)) return null;
  const { own, money } = purse(r), L = ids.map(i => by.get(i)), cost = p => own[p.id] || p.price, left = r1(money - sum(L, cost)), need = Object.fromEntries(FPL.ORDER.map(k => [k, FPL.NEED[k] - L.filter(p => p.pos === k).length]));
  const cheap = Object.fromEntries(FPL.ORDER.map(k => [k, D.players.filter(p => p.pos === k && p.st !== "u" && !ids.includes(p.id)).map(p => [cost(p), p.id]).sort((a, b) => a[0] - b[0]).slice(0, 6)]));
  const rest = p => sum(FPL.ORDER, k => sum(cheap[k].filter(c => c[1] !== p.id).slice(0, need[k] - (k === p.pos ? 1 : 0)), c => c[0]));
  const no = p => !need[p.pos] ? `You already have ${FPL.NEED[p.pos]} ${POSN[p.pos].toLowerCase()}s` : L.filter(q => q.team === p.team).length >= 3 ? `You already have 3 from ${p.team}` : left - cost(p) < rest(p) - 1e-6 ? `Leaves too little for the other ${14 - L.length}` : "";
  return { ids, L, own, money, left, need, cost, no, n: 15 - L.length };
}
function replay() {
  let sq = T.ids.map(i => by.get(i)), bank = T.bank, ft = T.ft; const out = [], good = [];
  for (let g = 0; g < W; g++) {
    const chip = T.chips[g] || "", mv = [], dn = [], before = sq; let start = sq, cash = bank;      // start and cash: the squad and bank once this week's done transfers are in
    for (const m of T.moves.filter(m => m.g === g).sort((a, b) => !!b.done - !!a.done)) {
      const o = by.get(m.out), i = by.get(m.in); if (chip === "fh") { good.push(m); continue; } if (!sq.includes(o) || sq.includes(i)) continue;
      sq = sq.map(p => p === o ? i : p); bank = r1(bank - (m.done ? m.cost : i.price - worth(o))); good.push(m); if (m.done) { dn.push(m); start = sq; cash = bank; } else mv.push(m);
    }
    const n = dn.length + sq.filter(p => !start.includes(p)).length, free = chip === "wc" || chip === "fh", hit = free ? 0 : Math.max(0, n - ft) * 4, was = T.fh[g], own = chip === "fh" ? Object.fromEntries(sq.map(p => [p.id, worth(p)])) : null, money = own && r1(bank + sum(sq, worth)), play = !own ? sq : was ? was.ids.map(i => by.get(i)) : modelHit(g, money, own);
    const line = own ? was && was.line : T.lines[g], l = (line && FPL.manual(play, g, line)) || FPL.lineup(play, g), left = own ? r1(money - sum(play, p => own[p.id] || p.price)) : bank;
    out.push({ g, before, start, cash, squad: play, own, money, mine: !!(own && was), bank: left, ft, moves: mv, made: dn, n, hit, chip, l, pts: l.pts + (chip === "tc" ? l.captain.x[g] : 0) + (chip === "bb" ? l.benchPts : 0) - hit, errs: FPL.check(play).concat(left < -0.001 ? [`£${f1(-left)}m over budget`] : []) });
    if (!free) ft = Math.min(5, Math.max(0, ft - n) + 1);
  }
  T.moves = good; return out;
}

/* Changes the user makes by hand. A line-up is stored only once they touch it; until then the best one is shown. */
const lineOf = l => ({ xi: l.xi.map(p => p.id), bench: l.bench.map(p => p.id), c: l.captain.id, v: l.vice.id });
const own = fn => { const r = replay()[T.g]; edit(() => { const L = lineOf(r.l); fn(L); if (r.own) hold(r).line = L; else T.lines[T.g] = L; }); };
function sub(a, b) { own(L => { const at = i => L.xi.includes(i) ? [L.xi, L.xi.indexOf(i)] : [L.bench, L.bench.indexOf(i)], [p, x] = at(a), [q, y] = at(b); p[x] = b; q[y] = a; for (const k of ["c", "v"]) if (!L.xi.includes(L[k])) L[k] = null; }); }
const renamed = (L, from, to) => { const f = i => i === from ? to : i; return { xi: L.xi.map(f), bench: L.bench.map(f), c: f(L.c), v: f(L.v) }; }, relabel = (from, to, g0) => { for (const g in T.lines) if (+g >= g0) T.lines[g] = renamed(T.lines[g], from, to); };
/* Swapping out someone who is only planned for this gameweek changes that transfer rather than adding another, as on FPL. */
const buy = (outId, inId) => {
  if (T.chips[T.g] === "fh") { const h = hold(replay()[T.g]); h.ids = h.ids.map(i => i === outId ? inId : i); if (h.line) h.line = renamed(h.line, outId, inId); return; }
  const k = T.moves.find(m => !m.done && m.g === T.g && m.in === outId); if (!k) T.moves.push({ g: T.g, out: outId, in: inId }); else if (k.out === inId) T.moves.splice(T.moves.indexOf(k), 1); else k.in = inId; relabel(outId, inId, T.g);
};
/* Takes a transfer back. If the player it brought in was sold again later, that later sale becomes a sale of the original player. */
function drop(m) {
  const k = T.moves.indexOf(m); if (k < 0) return; T.moves.splice(k, 1); const n = T.moves.find((x, j) => j >= k && x.g >= m.g && x.out === m.in);
  if (n) { n.out = m.out; if (n.done) n.cost = r1(n.cost + m.cost); if (n.out === n.in) T.moves.splice(T.moves.indexOf(n), 1); } relabel(m.in, m.out, m.g);
}
let short = "";      // the transfers we have already warned about
/* Marks planned transfers as made on FPL. Returns a reason instead if FPL can't have allowed them. Prices may have moved a little since, so a small shortfall is put down to that. */
function settle(L) {
  const r = replay()[0], sq = L.reduce((s, m) => s.map(p => p.id === m.out ? by.get(m.in) : p), r.start), cost = L.map(m => r1(by.get(m.in).price - worth(by.get(m.out)))), left = r1(r.cash - sum(cost, v => v)), bad = FPL.check(sq);
  if (bad.length) return `FPL wouldn't allow that: ${bad.join(", ")}.`; if (left < -.3 * L.length - 1e-6) return `That leaves you £${f1(-left)}m short.${r.moves.length > L.length ? " If you made them together, save them together." : " If your bank is wrong, change it under 'Load or change your team'."}`;
  if (left < -1e-6 && r.moves.length > L.length && r.bank > -1e-6) return `On its own that leaves you £${f1(-left)}m short. If you made these together, use "Save all ${r.moves.length} to my team".`;
  const ask = L.map(m => `${m.out},${m.in},${left}`).join(); if (left < -1e-6 && short !== ask) { short = ask; return `At today's prices you're £${f1(-left)}m short, so FPL won't accept this. If you already made it before the price changed, tap Save again.`; }
  short = ""; edit(() => L.forEach((m, i) => Object.assign(m, { done: true, paid: by.get(m.in).price, cost: r1(cost[i] + (i === L.length - 1 ? Math.min(0, left) : 0)) }))); return "";
}

function drawTeam() {
  const Q = replay(), r = Q[T.g], gw = D.gws[T.g];
  $("bank").value = f1(Q[0].cash); $("ft").value = T.ft; $("chip").value = r.chip;
  for (const o of $("chip").options) if (o.value) { const u = T.used.find(u => u.c === o.value && half(u.gw) === half(gw)); o.disabled = !!u; o.textContent = CHIP[o.value] + (u ? ` (used GW${u.gw})` : ""); }
  const now = LivePage.now(), open = now ? !now.final && now.gw : R && R.open;      // the gameweek still being played, if there is one
  const old = SE && R ? SE.weeks.map(w => { const c = w.picks.find(p => p[2] === 1)[0]; return `<button type="button" class="was" data-p="${w.gw}" aria-pressed="${back === w.gw}"><small>GW${w.gw}, ${w.gw === open || R.avg[w.gw - 1] == null ? now && now.on ? "live" : "so far" : "final"}</small><b>${w.pts}</b><small>${esc(Season.CHIP[w.chip] || "C " + (R.players[c] ? R.players[c].n : ""))}</small></button>`; }).join("") : "";
  $("weeks").innerHTML = old + Q.map(w => `<button type="button" data-g="${w.g}" aria-pressed="${back === null && w.g === T.g}"><small>GW${D.gws[w.g]}${w.g ? "" : ", next"}</small><b>${anew(w) && T.draft[w.g] ? "–" : f1(w.pts)}</b><small>${anew(w) && T.draft[w.g] ? `${T.draft[w.g].length} of 15 picked` : w.chip ? CHIP[w.chip] : w.n ? `${w.n} transfer${w.n > 1 ? "s" : ""}${w.hit ? `, −${w.hit}` : ""}` : "No transfers"}</small></button>`).join("");
  $("planning").hidden = $("chipbox").hidden = $("eleven").hidden = $("market").hidden = back !== null; $("swap").hidden = true; $("clearbox").hidden = back !== null || !anew(r);
  if (back !== null) return drawPast();
  const s = by.get(sel);
  $("teambox").open ||= T.example; $("tm-title").textContent = `${T.example ? "Example squad" : T.name || "Your squad"}, gameweek ${gw}`;
  if (T.example) say("This is an example made of the most-owned players. Load your own team above to replace it.");
  const d = draftOf(r); $("clearall").hidden = !!d; $("fillrest").hidden = $("putback").hidden = !d; if (d) return drawDraft(r, d);
  $("tm-sub").textContent = `${f1(r.pts)} expected points. ${r.bank < -0.001 ? `£${f1(-r.bank)}m short` : `£${f1(r.bank)}m in the bank`}, ${r.n && r.chip !== "wc" ? `${Math.max(0, r.ft - r.n)} of ` : ""}${r.ft} free transfer${r.ft > 1 ? "s" : ""}${r.n && r.chip !== "wc" ? " left" : ""}${r.hit ? `, a ${r.hit}-point hit` : ""}.${r.errs.length ? " Problem: " + r.errs.join(", ") + "." : ""}`;
  const bad = FPL.check(r.squad); if (r.own) $("tm-sub").textContent = `${f1(r.pts)} expected points. ${r.bank < -0.001 ? `£${f1(-r.bank)}m over` : `£${f1(r.bank)}m left of`} your £${f1(r.money)}m Free Hit budget. Changes are free, and your normal squad comes back after this gameweek.${bad.length ? " Problem: " + bad.join(", ") + "." : ""}`;
  $("tm-help").textContent = r.own && !s ? `${r.mine ? "This is your own Free Hit squad." : "This is the model's best Free Hit squad for your budget."} Tap a player to change it.` : s ? `${s.name} is selected. Tap a highlighted player to swap places, or use the panel.` : "Tap a player to sub, captain or transfer them.";
  pitch($("tm-pitch"), r.l, { btn: true, sel, can: s ? p => FPL.canSwap(r.l, s, p) : null, tc: r.chip === "tc", bb: r.chip === "bb", fresh: new Set(r.moves.map(m => m.in)), val: p => p.x[T.g], show: f1, fx: p => fix(p.team, T.g) });
  drawEleven(Q, r); drawMade(Q[0]); drawPlan(Q, r); drawMarket(r); drawPlayer(r);
}
/* Picking a new 15: every spot is on the pitch, filled or empty, and the panel lists who can go in the one that's selected. */
let slot = "", pickBy = "points", pickN = 12;
function drawDraft(r, d) {
  $("planning").hidden = $("eleven").hidden = $("market").hidden = true; const s = by.get(sel);
  $("tm-sub").textContent = `${d.L.length} of 15 picked. ${d.left < -0.001 ? `£${f1(-d.left)}m over` : `£${f1(d.left)}m left of`} your £${f1(d.money)}m budget${d.left > 0 && d.n > 1 ? `, about £${f1(d.left / d.n)}m each for the other ${d.n}` : ""}.`;
  $("tm-help").textContent = "Tap an empty spot to add a player, or tap a player to take them out."; $("fillrest").textContent = d.L.length ? `Fill the other ${d.n} for me` : "Pick all 15 for me";
  $("tm-pitch").innerHTML = FPL.ORDER.map(k => { const L = d.L.filter(p => p.pos === k); return `<div class="line">${L.map(p => card(p, { btn: true, on: p === s, warn: p.st && p.st !== "a" ? p.news : "", text: f1(p.x[T.g]), fx: fix(p.team, T.g) })).join("")}${Array.from({ length: d.need[k] }, (_, i) => `<button type="button" class="pl gap" data-slot="${k}" aria-pressed="${slot === k && !i}" aria-label="Add a ${POSN[k].toLowerCase()}">${shirt("")}<b>Add</b><span class="x">${k}</span><small>&nbsp;</small></button>`).join("")}</div>`; }).join("");
  if (s && !d.L.includes(s)) sel = null; if (!d.need[slot]) slot = ""; const box = $("swap"); box.hidden = !sel && !slot; if (box.hidden) return;
  $("p-cap").hidden = $("p-vice").hidden = $("p-swaps").hidden = true; $("p-more").hidden = $("p-out").hidden = !sel; $("p-find").hidden = !!sel;
  if (sel) { $("p-name").textContent = s.name; $("p-more").dataset.player = s.id; $("p-info").innerHTML = `${s.news ? `<span class="flag">${esc(s.news)}.</span> ` : ""}${POSN[s.pos]}, ${s.team}. ${f1(s.x[T.g])} expected points this gameweek. Costs you £${f1(d.cost(s))}m.`; return; }
  $("p-name").textContent = `Add a ${POSN[slot].toLowerCase()}`; $("p-info").textContent = `£${f1(d.left)}m left for ${d.n} player${d.n > 1 ? "s" : ""}.`; $("p-findt").hidden = true; if ($("p-q").value !== query) $("p-q").value = query; drawPicks(r, d);
}
function drawPicks(r, d) {
  const { to } = view(r), n = to - T.g, s = p => sum(p.x.slice(T.g, to), v => v), q = flat(query.trim()), tab = (k, t) => `<button type="button" class="q" data-psort="${k}" aria-pressed="${pickBy === k}">${t}</button>`;
  let L = D.players.filter(p => p.pos === slot && p.st !== "u" && !d.L.includes(p)); L = (q ? L.filter(p => flat(`${p.full} ${p.name} ${p.team} ${D.teams.find(t => t.short === p.team).name}`).includes(q)) : L.filter(p => !d.no(p))).sort(pickBy === "price" ? (a, b) => d.cost(a) - d.cost(b) || s(b) - s(a) : (a, b) => s(b) - s(a));
  $("p-list").innerHTML = `<div class="row" role="group" aria-label="Sort by">${tab("points", "Most points")}${tab("price", "Cheapest")}</div><p class="note">Points are for ${n > 1 ? `the next ${n} gameweeks` : "this gameweek"}.</p>` + (L.slice(0, pickN).map(p => { const no = d.no(p); return `<div class="li"><div><strong>${who(p)}</strong><small>${p.team}, £${f1(d.cost(p))}m, ${esc(fix(p.team, T.g))}${no ? `. <span class="flag">${no}</span>` : ""}${p.news ? `. <span class="flag">${esc(p.news)}</span>` : ""}</small></div><div class="n">${f1(s(p))}</div><button type="button" class="q" data-add="${p.id}" ${no ? "disabled" : ""}>Add</button></div>`; }).join("") || `<p>${q ? "No player matches that." : "Nobody fits. Take someone out to free up money."}</p>`) + (L.length > pickN ? `<p><button type="button" class="q" data-pmore="1">Show more</button></p>` : "");
}
/* Puts a player in, moves on to the next empty spot, and finishes the squad with the fifteenth. */
function pickIn(id) {
  const r = replay()[T.g], d = draftOf(r), p = by.get(id); if (!d || d.no(p)) return; sel = null; query = ""; pickN = 12; const left = { ...d.need }; left[p.pos]--; slot = left[p.pos] ? p.pos : FPL.ORDER.find(k => left[k]) || "";
  edit(() => { if (d.n === 1) { become(r, [...d.ids, id]); say(`All 15 picked, with £${f1(d.left - d.cost(p))}m left. Tap a player to sub, captain or swap them.`); } else T.draft[T.g] = [...d.ids, id]; }); if (d.n > 1) $("p-list").scrollTop = $("swap").scrollTop = 0;
}
function takeOut(id) { const r = replay()[T.g], d = draftOf(r), p = by.get(id); sel = null; slot = p.pos; query = ""; pickN = 12; edit(() => { T.draft[T.g] = (d ? d.ids : r.squad.map(p => p.id)).filter(i => i !== id); }); }
/* The best 11 of the 15, and the subs that get there. Compared with the pitch if the user has changed it, otherwise with the line-up they had the gameweek before. */
function drawEleven(Q, r) {
  const g = T.g, up = v => v < .05 ? "under 0.1" : "+" + f1(v), names = L => L.map(p => esc(p.name)).join(", ");
  const last = Q.slice(0, g).reverse().find(w => w.chip !== "fh"), was = last ? [...last.l.xi, ...last.l.bench] : Q[0].before, now = r.squad.filter(p => !was.includes(p)), gone = was.filter(p => !r.squad.includes(p));
  const ids = was.map(p => { if (!gone.includes(p)) return p.id; const k = now.findIndex(n => n.pos === p.pos); return k < 0 ? 0 : now.splice(k, 1)[0].id; }), ref = r.l.own ? r.l : r.own || (T.example && !last) ? null : FPL.manual(r.squad, g, { xi: ids.slice(0, 11), bench: ids.slice(11) });
  const S = FPL.subs(ref || r.l, g), b = S.best, cap = r.l.own ? (b.captain.x[g] - r.l.captain.x[g]) * (r.chip === "tc" ? 2 : 1) : 0, gain = sum(S.subs, s => s.gain) + (cap > 1e-9 ? cap : 0), shape = ["DEF", "MID", "FWD"].map(k => b.xi.filter(p => p.pos === k).length).join("-");
  $("best").textContent = r.chip === "bb" ? "Use the best captain" : "Use my best 11";
  if (r.chip === "bb") {      // everyone scores, so there is no best 11, only a best captain
    $("el-t").textContent = `Bench Boost: all 15 play in gameweek ${D.gws[g]}`; $("best").hidden = !(r.l.own && cap > .001);
    $("el").innerHTML = `<p>${f1(r.l.pts + r.l.benchPts)} expected points before any hit, ${f1(r.l.benchPts)} of them from the bench. Everyone scores, so subs make no difference this week. Your captain still does.</p><p><b>Captain:</b> ${esc(r.l.captain.name)}. <b>Vice-captain:</b> ${esc(r.l.vice.name)}.</p>` + (r.l.own && cap > .001 ? `<div class="li"><div><strong>Captain ${esc(b.captain.name)}, not ${esc(r.l.captain.name)}</strong><small>The captain's points count twice</small></div><div class="n">${up(cap)}</div></div>` : "");
    return;
  }
  $("el-t").textContent = `Your best 11 for gameweek ${D.gws[g]}`; $("best").hidden = !(r.l.own && gain > .001);
  $("el").innerHTML = `<p><b>Start (${shape}):</b> ${names(b.xi)}.</p><p><b>Bench, in order:</b> ${names(b.bench)}.</p><p><b>Captain:</b> ${esc(b.captain.name)}. <b>Vice-captain:</b> ${esc(b.vice.name)}.</p>` + (!ref ? "" : `<h4>Subs that gain points</h4>` +
    (S.subs.map(s => `<div class="li"><div><strong>${who(s.on)} on, ${who(s.off)} off</strong><small>${f1(s.on.x[g])} expected points against ${f1(s.off.x[g])}</small></div><div class="n">${up(r1(s.on.x[g]) - r1(s.off.x[g]))}</div>${r.l.own && FPL.canSwap(r.l, s.on, s.off) ? `<button type="button" class="q" data-on="${s.on.id}" data-off="${s.off.id}">Sub</button>` : ""}</div>`).join("") +
    (cap > .001 ? `<div class="li"><div><strong>Captain ${esc(b.captain.name)}, not ${esc(r.l.captain.name)}</strong><small>The captain's points count ${r.chip === "tc" ? "three times" : "twice"}</small></div><div class="n">${up(cap)}</div></div>` : "") || "<p>None. This is already your best 11.</p>") +
    `<p class="note">${r.l.own ? "Compared with the line-up on the pitch." : !ref ? "The pitch already shows the best 11." : last ? `Compared with your gameweek ${D.gws[last.g]} line-up. The pitch already shows the best 11.` : "Compared with your line-up at the last deadline, because FPL keeps later changes private. The pitch already shows the best 11."}</p>`);
}
/* What extra transfers would cost in points, on top of what this gameweek already has. */
const costs = (r, L) => { if (r.chip === "wc" || r.own) return 0; const sq = r.squad.map(p => { const m = L.find(m => m.out === p); return m ? m.in : p; }); return Math.max(0, Math.max(0, r.made.length + sq.filter(p => !r.start.includes(p)).length - r.ft) * 4 - r.hit); };
/* Everyone the user could sign with one transfer: each player who fits the budget and the 3-per-club limit, swapped for whoever's sale gains the most. */
const mk = { pos: "", out: 0, n: 10 };
function options(r, ins, outs) {
  const { to, chips } = view(r), s = p => sum(p.x.slice(T.g, to), v => v), cnt = {}, S = new Map(); r.squad.forEach(p => cnt[p.team] = (cnt[p.team] || 0) + 1);
  const sc = p => S.get(p) ?? (S.set(p, s(p)), S.get(p)), O = outs.map(o => [o, r.bank + gets(r, o)]).sort((a, b) => sc(a[0]) - sc(b[0]));
  const all = ins.flatMap(p => O.filter(([o, cash]) => o.pos === p.pos).map(([o, cash]) => ({ in: p, out: o, bank: r1(cash - price(r, p)), ok: cash - price(r, p) > -1e-6 && (cnt[p.team] || 0) - (o.team === p.team) < 3, club: (cnt[p.team] || 0) - (o.team === p.team) >= 3, d: sc(p) - sc(o) })));
  const base = FPL.horizon(r.squad, T.g, to, chips); return { all, left: to - T.g, gain: m => FPL.horizon(r.squad.map(p => p === m.out ? m.in : p), T.g, to, chips) - base };
}
function drawMarket(r) {
  const free = r.chip === "wc" || r.own, cost = !free && r.n >= r.ft ? 4 : 0;
  if (!r.squad.some(p => p.id === mk.out)) mk.out = 0;
  $("mk-out").innerHTML = `<option value="0">Anyone` + FPL.ORDER.flatMap(k => r.squad.filter(p => p.pos === k)).map(p => `<option value="${p.id}">${esc(p.name)}`).join(""); $("mk-out").value = mk.out; $("mk-pos").value = mk.pos;
  $("mk-facts").innerHTML = [["Free transfers left", free ? "No limit" : `${Math.max(0, r.ft - r.n)} of ${r.ft}`], [r.own ? "Free Hit money left" : "In the bank", `${r.bank < -0.001 ? "−" : ""}£${f1(Math.abs(r.bank))}m`], ["Your next transfer", cost ? "Costs 4 points" : "Free"]].map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join("");
  const have = new Set(r.squad), outs = r.squad.filter(p => mk.out ? p.id === mk.out : !mk.pos || p.pos === mk.pos), o = options(r, D.players.filter(p => !have.has(p) && p.st !== "u"), outs), seen = new Set();
  const fit = o.all.filter(m => m.ok), L = fit.filter(m => !seen.has(m.in) && seen.add(m.in)).sort((a, b) => b.d - a.d);      // first a quick order, then the exact gain for the best of them
  const short = new Set(L.slice(0, Math.max(40, mk.n + 10)).map(m => m.in)), best = new Map(); for (const m of fit) if (short.has(m.in)) { m.gain = o.gain(m); if (!best.has(m.in) || m.gain > best.get(m.in).gain) best.set(m.in, m); }
  const top = [...best.values()].sort((a, b) => b.gain - a.gain);
  $("mk-t").textContent = `${r.own ? "Players for your Free Hit in" : "Transfers available for"} gameweek ${D.gws[T.g]}`;
  $("mk-note").textContent = L.length ? `${L.length} players fit your budget. Points gained are ${r.own ? "for this gameweek" : `over ${o.left} gameweek${o.left > 1 ? "s" : ""}, before any hit`}. Tap a name for stats and fixtures.` : "";
  $("mk-list").innerHTML = top.slice(0, mk.n).map(m => { const hit = costs(r, [m]); return `<div class="li"><div><strong>${who(m.in)}</strong><small>${m.in.team} ${POSN[m.in.pos].toLowerCase()}, £${f1(price(r, m.in))}m, ${esc(fix(m.in.team, T.g))}. For ${esc(m.out.name)}, leaves £${f1(m.bank)}m${hit ? `, costs a ${hit}-point hit` : ""}</small></div><div class="n">${m.gain > 0 ? "+" : ""}${f1(m.gain)}</div><button type="button" class="q" data-buy="${m.out.id},${m.in.id}">Buy</button></div>`; }).join("") || `<p>${r.errs.length ? "Fix the problem above to see who you can sign." : "Nobody fits. Try selling someone else."}</p>`;
  $("mk-more").hidden = L.length <= mk.n;
}
/* A transfer the user can't afford: second transfers that would pay for it, shown in the same box as the player card. */
const finder = (o, i, gap) => `<button type="button" class="q" data-fund="${o.id},${i.id}" aria-label="Find £${f1(gap)}m to buy ${esc(i.name)}">Find £${f1(gap)}m</button>`;
let fundBy = "points", fundFor = null;
const varied = L => { const n = {}; return L.filter(o => { const k = o.moves[0].out.id; return (n[k] = (n[k] || 0) + 1) <= 2; }).slice(0, 8); };      // at most two ideas per player sold
const planned = r => r.moves.map(m => m.in);
function openFund(outId, inId) {
  const r = replay()[T.g], o = by.get(outId), i = by.get(inId); if (!r.squad.includes(o) || r.squad.includes(i)) return; fundFor = [outId, inId];
  const c = view(r), { to } = c, n = to - T.g, left = r1(r.bank + gets(r, o) - price(r, i)), F = FPL.fund(r.squad.map(p => p === o ? i : p), left, D.players, T.g, to, { ...c, lock: [...planned(r), inId], base: FPL.horizon(r.squad, T.g, to, c.chips) });
  const L = varied(fundBy === "money" ? [...F.list].sort((a, b) => b.bank - a.bank || b.gain - a.gain) : F.list), tab = (k, t) => `<button type="button" class="q" data-fsort="${k}" aria-pressed="${fundBy === k}">${t}</button>`;
  $("pb-shirt").innerHTML = shirt(i.team); $("pb-name").textContent = `Find £${f1(-left)}m for ${i.name}`; $("pb-sub").textContent = `${o.name} to ${i.name} leaves you £${f1(-left)}m short in gameweek ${D.gws[T.g]}.`;
  $("pb").innerHTML = L.length ? `<p>Add one of these to pay for it. Points are for both transfers together ${r.own ? "this gameweek" : `over ${n} gameweek${n > 1 ? "s" : ""}, before any hit`}.</p><div class="row" role="group" aria-label="Sort by">${tab("points", "Most points")}${tab("money", "Most money left")}</div>` +
    L.map(m => { const [x] = m.moves, hit = costs(r, [{ out: o, in: i }, x]); return `<div class="li"><div><strong>${who(x.out)} to ${who(x.in)}</strong><small>Frees £${f1(m.free)}m, leaves £${f1(m.bank)}m${hit ? `, costs a ${hit}-point hit` : ""}</small></div><div class="n">${m.gain > 0 ? "+" : ""}${f1(m.gain)}</div><button type="button" data-both="${outId},${inId},${x.out.id},${x.in.id}">Add both</button></div>`; }).join("")
    : `<p>One more transfer can't free up that much.${F.most ? ` The most you can free is £${f1(F.most.free)}m, by swapping ${who(F.most.out)} for ${who(F.most.in)}.` : ""} Try a cheaper player, or make a cheaper swap first and come back.</p>`;
  if ($("pbox").open) $("pb").querySelector("[data-fsort][aria-pressed=true]")?.focus(); else $("pbox").showModal(); $("pbox").scrollTop = 0;
}
/* The player card. It opens from any name or shirt, and can plan the transfer too. */
function openCard(id) {
  const p = by.get(id); if (!p) return; const r = replay()[T.g], d = draftOf(r), mine = (d ? d.L : r.squad).includes(p); let extra = "";
  if (d) extra = mine ? `<p><button type="button" class="q" data-cut="${p.id}">Remove from squad</button></p>` : p.st === "u" ? "" : `<p><button type="button" data-add="${p.id}" ${d.no(p) ? "disabled" : ""}>Add to your squad for £${f1(d.cost(p))}m</button></p>${d.no(p) ? `<p class="flag">${d.no(p)}.</p>` : ""}`;
  else if (mine) extra = `<p><button type="button" data-pick="${p.id}">Sub, captain or transfer out</button></p>`;
  else if (p.st !== "u") {
    const o = options(r, [p], r.squad); o.all.forEach(m => m.gain = o.gain(m));
    extra = `<details><summary>Bring into ${r.own ? "the Free Hit squad" : T.example ? "the example squad" : "your team"} for gameweek ${D.gws[T.g]}</summary>${o.all.sort((a, b) => b.ok - a.ok || b.gain - a.gain).map(m => { const hit = costs(r, [m]); return `<div class="li"><div><strong>For ${who(m.out)}</strong><small>${m.ok ? `Leaves £${f1(m.bank)}m${hit ? `, costs a ${hit}-point hit` : ""}` : `<span class="flag">${m.club ? `You already have 3 from ${p.team}` : `£${f1(-m.bank)}m over budget`}</span>`}</small></div><div class="n">${m.gain > 0 ? "+" : ""}${f1(m.gain)}</div>${!m.ok && !m.club && m.bank < 0 ? finder(m.out, p, -m.bank) : `<button type="button" class="q" data-buy="${m.out.id},${p.id}" ${m.ok ? "" : "disabled"}>Buy</button>`}</div>`; }).join("")}<p class="note">Points gained ${r.own ? "this gameweek" : `over ${o.left} gameweek${o.left > 1 ? "s" : ""}, before any hit`}.</p></details>`;
  }
  const club = D.teams.find(t => t.short === p.team).name; $("pb-shirt").innerHTML = shirt(p.team); $("pb-name").textContent = p.name; $("pb-sub").textContent = `${p.full}, ${club}, ${POSN[p.pos].toLowerCase()}`;
  $("pb").innerHTML = Player.html(p, { D, R, esc, f1, club, extra: extra + LivePage.card(p.id), fix: (t, g) => teamFix[t + g] || [] }); if (!$("pbox").open) $("pbox").showModal(); $("pbox").scrollTop = 0;
}
/* This gameweek's transfers: save the ones made on FPL so the squad matches, or reverse them. */
let madeMsg = "";
function drawMade(r) {
  const row = (m, small, b) => `<div class="li"><div><strong>${who(by.get(m.out))} to ${who(by.get(m.in))}</strong><small>${small}</small></div>${b}</div>`, key = m => `${m.out},${m.in}`, saved = made(); $("madebox").hidden = T.example; if (T.example) return;
  $("made-t").textContent = `Gameweek ${D.gw} transfers`;
  $("made").innerHTML = `<p>${r.own ? "On a Free Hit your normal squad stays as it is and comes back next gameweek, so there's nothing to save here. Make the Free Hit itself on FPL, because this site can't do it for you." : r.moves.length ? "Made these on FPL? Save them so your squad, bank and free transfers here match. This site can't make transfers for you." : saved.length ? "These are saved, so your squad here matches FPL. Reverse one to get the old player back." : "Made a transfer on FPL? Tap the player who left, buy the new one, then save it here so your squad matches."}</p>` +
    saved.map(m => row(m, "Saved to your team", `<button type="button" class="q" data-rev="${key(m)}">Reverse</button>`)).join("") + r.moves.map(m => row(m, r.bank < -0.001 ? `<span class="flag">£${f1(-r.bank)}m over budget, so FPL won't accept it</span>` : "Planned, not saved yet", `${r.bank < -0.001 ? `<button type="button" class="q" data-no="${key(m)}">Remove</button> ` : ""}<button type="button" data-save="${key(m)}">Save</button>`)).join("") +
    `<p class="err" role="alert">${esc(madeMsg)}</p>` + (r.moves.length > 1 || saved.length > 1 ? `<div class="row">${r.moves.length > 1 ? `<button type="button" data-save="all">Save all ${r.moves.length} to my team</button>` : ""}${saved.length > 1 ? `<button type="button" class="q" data-rev="all">Reverse all ${saved.length}</button>` : ""}</div>` : ""); madeMsg = "";
}
function drawPast() {
  const w = SE.weeks.find(w => w.gw === back), P = i => { const p = R.players[i] || { n: "Unknown", t: "", p: "MID", x: [] }; return { id: i, name: p.n, team: p.t, pos: p.p, pts: p.x[back - 1] ?? 0 }; };
  const all = w.picks.map(p => ({ ...P(p[0]), m: p[1], cv: p[2] })), l = { xi: all.slice(0, 11), bench: all.slice(11), captain: all.find(p => p.m >= 2) || all.find(p => p.cv === 1), vice: all.find(p => p.cv === 2) }, z = Season.study(SE, R).weeks.find(x => x.gw === back), plan = T.log[back];
  $("tm-title").textContent = `${T.name || "Your squad"}, gameweek ${back}`; $("best").hidden = true;
  const now = LivePage.now(), have = R.avg[back - 1] != null, open = now ? !now.final && now.gw === back : R.open === back || !have, moved = z.mv.length ? "In: " + z.mv.map(m => `${P(m.in).name} for ${P(m.out).name}`).join(", ") + (w.hit ? ` (−${w.hit})` : "") : w.chip === "freehit" ? "Free Hit squad for one week" : "No transfers", fresh = new Set(z.mv.map(m => m.in)), said = plan ? `Your plan here predicted ${f1(plan.x)}` : "";
  if (now && open && w.live) {                                        // still being played: the same live scoring as the Live page
    const r = LivePage.total(w.live), rk = LivePage.rank(w.live, r), many = (k, t) => `${k} player${k === 1 ? "" : "s"} ${t}`, going = [r.now ? `${r.now} playing now` : "", r.left ? many(r.left, "still to play") : ""].filter(Boolean).join(" and ") || "and everyone has played";
    $("tm-sub").innerHTML = `<b>${r.pts} points so far</b>, ${going}. The average is ${now.avg}. ${rk && !rk.own ? `Live rank about ${rk.rank.toLocaleString()}` : `Overall rank ${w.live.fpl.rank.toLocaleString()}`}.${w.chip ? ` ${Season.CHIP[w.chip]} played.` : ""}`;
    $("tm-help").innerHTML = [esc(moved), r.moved ? `${esc(r.cap.name)} is captain now` : "", r.subs.length ? "Auto-subs: " + r.subs.map(s => `${esc(s.on.name)} for ${esc(s.off.name)}${s.sure ? "" : " if they play"}`).join(", ") : "", r.plays.length === 15 ? "" : `${w.bench} points on the bench`, said, now.on ? "Bonus is counted as it stands" : "", `Updated at ${now.at}`].filter(Boolean).join(". ") + `. <a href="#live">Matches and mini-leagues</a>`;
    return LivePage.show($("tm-pitch"), r, fresh);
  }
  $("tm-sub").textContent = `${w.pts} points${open ? ` so far, with matches still being played or checked.${have ? ` The average is ${z.avg}.` : ""}` : `, the average was ${z.avg}.`} Overall rank ${w.rank.toLocaleString()}.${w.chip ? ` ${Season.CHIP[w.chip]} played.` : ""}`;
  $("tm-help").textContent = [moved, w.subs.length ? "Auto-subs: " + w.subs.map(s => `${P(s[0]).name} for ${P(s[1]).name}`).join(", ") : "", `${w.bench} points on the bench`, said].filter(Boolean).join(". ") + ".";
  pitch($("tm-pitch"), l, { text: p => have ? p.pts * Math.max(1, p.m) : "–", fx: p => (R.fx[p.team] || [])[back - 1] || "", fresh });
}
/* The saved results are up to a day old. While a gameweek is on, its points come from the live scores instead: every player's, and this team's with bonus and automatic subs. */
function liveIn() {
  const s = LivePage.now(), i = s && s.gw - 1; if (!s || !R || !R.avg || R.avg.length < i) return; R.avg[i] = s.avg;
  for (const id in s.el) {
    const e = s.el[id], p = R.players[id] ??= { n: e[0], t: e[1], p: e[2], x: Array(i).fill(null) }, why = k => ((s.why[id] || []).find(w => w[0] === k) || [0, 0])[1]; if (p.x.length < i) continue;
    const on = e[6] || s.begun(e[1]); p.x[i] = on ? e[3] : null; if (p.m) { p.m[i] = on ? e[4] : null; p.g[i] = on ? why("goals_scored") : null; p.a[i] = on ? why("assists") : null; for (const k of ["e", "k"]) p[k][i] ??= null; }
  }
  if (SEASON) SE = s.final ? SEASON : { ...SEASON, weeks: SEASON.weeks.map(w => { if (w.gw !== s.gw) return w; const live = played(s.gw), r = LivePage.total(live); return { ...w, live, pts: r.pts, total: r.live, bench: r.plays.length === 15 ? 0 : sum(r.bench, p => p.pts) }; }) };
}
const played = gw => { const W = SEASON ? SEASON.weeks : [], k = W.findIndex(w => w.gw === gw); return k < 0 ? null : Live.squad(W[k], W[k - 1]); };
/* New live scores have arrived. Only what they change is redrawn, so nobody loses their place while planning. */
function liveNow() {
  const s = LivePage.now(), mine = () => ((SE && SE.weeks.find(w => w.gw === s.gw)) || {}).pts, was = mine(); $("nav-live").classList.toggle("on", s.on); liveIn(); const pts = mine(), k = `${s.gw},${s.final},${s.on}`, b = $("weeks").querySelector(`[data-p="${s.gw}"] b`);
  if (k !== liveKey || back === s.gw) drawTeam(); else if (b) b.textContent = pts;
  if (pts !== was || k !== liveKey) drawSeason(); liveKey = k;
}
function drawPlan(Q, r) {
  const nm = m => m.map(x => `${who(x.out)} to ${who(x.in)}`).join("<br>"), c = view(r), { to } = c, left = to - T.g; sugg = []; $("sugg-t").textContent = r.own ? "Your Free Hit squad" : "Suggested transfers";
  if (r.own) return drawHit(r), drawTotal(Q, r);
  if (r.bank < -0.001 && !FPL.check(r.squad).length) {
    const F = FPL.fund(r.squad, r.bank, D.players, T.g, to, { ...c, lock: planned(r) }); sugg = varied(F.list).slice(0, 5);
    $("sugg").innerHTML = sugg.length ? `<p>Your plan is £${f1(-r.bank)}m over budget. One of these would pay for it. The points are what it adds or costs over ${left} gameweek${left > 1 ? "s" : ""}, before any hit.</p>` + sugg.map((o, i) => { const hit = costs(r, o.moves); return `<div class="li"><div><strong>${nm(o.moves)}</strong><small>Frees £${f1(o.free)}m, leaves £${f1(o.bank)}m${hit ? `, costs a ${hit}-point hit` : ""}</small></div><div class="n">${o.gain > 0 ? "+" : ""}${f1(o.gain)}</div><button type="button" class="q" data-s="${i}">Add</button></div>`; }).join("")
      : `<p>Your plan is £${f1(-r.bank)}m over budget, and one more transfer can't free up that much. Remove a transfer from your plan.</p>`;
  } else if (r.errs.length) $("sugg").innerHTML = "<p>Fix the problem above to see suggestions.</p>";
  else {
    const m = FPL.moves(r.squad, r.bank, D.players, T.g, to, c); sugg = [...m.one.slice(0, 3), ...m.two.slice(0, 2)];
    $("sugg").innerHTML = `<p class="note">Extra points over ${left} gameweek${left > 1 ? "s" : ""}, before any hit.</p>` + (sugg.map((o, i) => { const hit = costs(r, o.moves); return `<div class="li"><div><strong>${nm(o.moves)}</strong><small>Leaves £${f1(o.bank)}m${hit ? `, costs a ${hit}-point hit` : ""}</small></div><div class="n">+${f1(o.gain)}</div><button type="button" class="q" data-s="${i}">Add</button></div>`; }).join("") || "<p>No transfer improves this squad.</p>") + `<button type="button" class="lk" data-all="1">See everyone you can sign</button>`;
  }
  drawTotal(Q, r);
}
/* A Free Hit week: how the squad compares with the model's, changes that would help or pay for it, and ways to start again. */
function drawHit(r) {
  const g = T.g, gw = D.gws[g], c = view(r), top = modelHit(g, r.money, r.own), best = FPL.lineup(top, g).pts, up = v => (v > 0 ? "+" : "") + f1(v), over = r.bank < -0.001;
  const full = FPL.check(r.squad).length, F = full || !r.mine ? [] : over ? varied(FPL.fund(r.squad, r.bank, D.players, g, c.to, c).list).slice(0, 5) : FPL.moves(r.squad, r.bank, D.players, g, c.to, { ...c, double: false }).one.slice(0, 5); sugg = F;
  $("sugg").innerHTML = (r.mine ? `<p>${f1(r.pts)} expected points in gameweek ${gw}. The model's best squad for the same money gets ${f1(best)}.</p>` : `<p>This is the model's pick for gameweek ${gw}. Tap anyone on the pitch to swap, sub or captain them, or start from your own 15.</p>`) +
    (full ? "<p>Fix the problem above to see suggestions.</p>" : over ? `<p>${F.length ? `You're £${f1(-r.bank)}m over budget. One of these would pay for it:` : `You're £${f1(-r.bank)}m over budget, and one more change can't free up that much.`}</p>` : F.length ? "<h4>Changes that gain points</h4>" : "") +
    F.map((o, i) => { const [m] = o.moves; return `<div class="li"><div><strong>${who(m.out)} to ${who(m.in)}</strong><small>Leaves £${f1(o.bank)}m</small></div><div class="n">${up(o.gain)}</div><button type="button" class="q" data-s="${i}">Add</button></div>`; }).join("") +
    `<div class="row">${r.mine ? `<button type="button" class="q" data-hit="model">Use the model's squad</button>` : ""}<button type="button" class="q" data-hit="own">Start from my own 15</button></div>`;
}
function drawTotal(Q, r) {
  const all = Q.flatMap(w => w.moves), q = Q[0], base = sum([...Array(W).keys()], g => FPL.lineup(q.start, g).pts) - (q.chip === "wc" || q.chip === "fh" ? 0 : Math.max(0, q.made.length - q.ft) * 4);
  $("plan").innerHTML = `<p>${f1(sum(Q, w => w.pts))} points over ${W} gameweeks. Making no ${q.made.length ? "more " : ""}transfers and playing no chips gives ${f1(base)}.</p>` + all.map(m => `<div class="li"><div><strong>${who(by.get(m.out))} to ${who(by.get(m.in))}</strong><small>Gameweek ${D.gws[m.g]}</small></div><button type="button" class="q" data-rm="${m.g},${m.out},${m.in}">Remove</button></div>`).join("");
  $("undo").disabled = !past.length; $("wild").hidden = r.chip !== "wc";
}

/* The panel for the player who is selected on the pitch. */
function drawPlayer(r) {
  const o = by.get(sel), box = $("swap"); if (!o || !r.squad.includes(o)) { box.hidden = true; return; }
  const on = r.l.xi.includes(o), { to } = view(r); box.hidden = $("p-more").hidden = $("p-swaps").hidden = $("p-find").hidden = $("p-findt").hidden = false; $("p-out").hidden = !anew(r);
  $("p-name").textContent = o.name; $("p-more").dataset.player = o.id;
  $("p-info").innerHTML = `${o.news ? `<span class="flag">${esc(o.news)}.</span> ` : ""}${POSN[o.pos]}, ${o.team}. ${f1(o.x[T.g])} expected points this gameweek${to - T.g > 1 ? ` and ${f1(sum(o.x.slice(T.g, to), v => v))} over the next ${to - T.g}` : ""}. ${r.own ? "Costs you" : "Sells for"} £${f1(gets(r, o))}m.`;
  $("p-cap").hidden = $("p-vice").hidden = !on; $("p-cap").disabled = o === r.l.captain; $("p-vice").disabled = o === r.l.vice || o === r.l.captain;
  const L = [...r.l.xi, ...r.l.bench].filter(p => FPL.canSwap(r.l, o, p));
  $("p-subs").innerHTML = L.map(p => `<button type="button" class="q" data-sub="${p.id}">${esc(p.name)} ${f1(p.x[T.g])}</button>`).join("") || "<span>Nobody can swap with this player and keep a legal line-up.</span>"; $("p-subt").textContent = on ? "Take off for" : L.some(p => r.l.xi.includes(p)) ? "Bring on for, or change the bench order with" : "Change the bench order with";
  if ($("p-q").value !== query) $("p-q").value = query; drawTargets(r, o);
}
function drawTargets(r, o) {
  const { to } = view(r), s = p => sum(p.x.slice(T.g, to), v => v), cnt = {}; r.squad.forEach(p => { if (p !== o) cnt[p.team] = (cnt[p.team] || 0) + 1; }); const q = flat(query.trim());
  const left = p => r1(r.bank + gets(r, o) - price(r, p)), full = p => (cnt[p.team] || 0) >= 3, dear = p => left(p) < -1e-6 && price(r, p) > gets(r, o); let L = D.players.filter(p => p.pos === o.pos && !r.squad.includes(p));
  L = q ? L.filter(p => flat(`${p.full} ${p.name} ${p.team} ${D.teams.find(t => t.short === p.team).name}`).includes(q)) : L.filter(p => left(p) > -1e-6 && !full(p));
  $("p-list").innerHTML = L.sort((a, b) => s(b) - s(a)).slice(0, q ? 20 : 8).map(p => `<div class="li"><div><strong>${who(p)}</strong><small>${p.team}, £${f1(price(r, p))}m, ${esc(fix(p.team, T.g))}. ${full(p) ? `<span class="flag">You already have 3 from ${p.team}</span>` : left(p) > -1e-6 ? `Leaves £${f1(left(p))}m` : `<span class="flag">£${f1(-left(p))}m over budget</span>`}${p.news ? `. <span class="flag">${esc(p.news)}</span>` : ""}</small></div><div class="n">${f1(s(p))}</div>${dear(p) && !full(p) ? finder(o, p, -left(p)) : `<button type="button" class="q" data-in="${p.id}" ${full(p) ? "disabled" : ""}>Buy</button>`}</div>`).join("") || "<p>No player matches that.</p>";
  if (!q) $("p-list").innerHTML += `<p class="note">Want someone you can't afford? Search for them, and you'll get a second transfer that pays for it.</p>`;
}

/* ---------- loading a team, and its past ---------- */
function applyTeam(t, o = {}) {
  if (t.ids.length !== 15 || new Set(t.ids).size !== 15) throw new Error(`Only ${t.ids.length} of the 15 players could be matched${t.missing ? `, ${t.missing} may have left the league` : ""}.`);
  const same = !T.example && o.id && String(T.id) === String(o.id), set = () => { T = { ...(same ? T : blank()), id: o.id ? String(o.id) : null, ids: t.ids, bank: t.bank, ft: t.ft || (same ? T.ft : 1), sell: t.sell || {}, name: t.name, event: t.event, example: false, used: (t.chips || []).map(c => ({ c: APICHIP[c.name], gw: c.event })).filter(c => c.c) }; if (!same) T.g = 0; };
  sel = null; back = null; if (o.quiet) { set(); keep(); drawTeam(); } else edit(set);
  $("paste").hidden = true; $("teambox").open = false; if (o.id) $("tid").value = o.id;
  say(`Loaded ${t.name || "your team"}${t.event ? ` as it stood after gameweek ${t.event}` : ""}.${t.ft ? "" : " Check your free transfers under 'Load or change your team'."}${t.chip === "freehit" ? " You played a Free Hit that week, so this may not be your real squad." : ""}${t.sell ? "" : " Selling prices use today's price, so your real budget can be slightly lower."}`);
}
function applySeason(s) { SE = SEASON = s && s.weeks && s.weeks.length ? s : null; if (SE) SEASON.of = T.id; liveIn(); drawTeam(); showNext(); drawSeason(); LivePage.wake(); }
function drawSeason() { const el = $("season"), more = el.querySelector("details[open]"); if (SE && R) Season.draw(el, SE, R, { esc, log: T.log, open: gw => { back = gw; sel = null; drawTeam(); $("tm-title").scrollIntoView({ block: "center" }); } }); else el.innerHTML = `<h2>Your season</h2><p>Load a team by its ID to see its past gameweeks, captains, chips and transfers here.</p>`; if (more) el.querySelector("details")?.setAttribute("open", ""); }
function showNext() { const w = $("weeks"), b = w.querySelector("[data-g]"), p = b && b.previousElementSibling; w.scrollLeft = 0; if (p) w.scrollLeft = p.getBoundingClientRect().left - w.getBoundingClientRect().left; }
/* Asks this site's own lookups. FPL refuses some of the servers they run on, so a refused question is asked again through api/spare, which runs on another one. */
const spare = {};
async function lookup(path) {
  const [of, q] = path.split("?"), ways = [`api/${path}`, `api/spare?of=${of}${q ? "&" + q : ""}`]; let r, j; if (Date.now() < spare[of]) ways.reverse();
  for (const u of ways) {
    r = await fetch(u); j = await r.json().catch(() => null); if (r.ok && j) { if (u === ways[1]) spare[of] = u.startsWith("api/spare") ? Date.now() + 600000 : 0; return j; }
    if (r.status < 500 && !(r.status === 403 && !j)) break;
  }
  if (r.status === 403 || r.status === 429) throw new Error("That's a lot of lookups in a short time. Wait a minute, then try again."); const none = !j && r.status < 500;
  throw Object.assign(new Error(none ? "offline" : (j && j.error) || "FPL isn't answering right now. Try again in a minute."), { none });
}
/* FPL changes prices every night, hours before our own daily update, so a loaded team brings today's prices with it. */
function reprice(now) {
  let n = 0; for (const p of D.players) { const v = now && now[p.id] / 10; if (v >= 3 && v <= 20 && v !== p.price) { p.price = v; n++; } }
  if (n) drawPlayers();
}
async function load(id, quiet) {
  if (MINE && String(MINE.id) === id) { applyTeam(FPL.readTeam(MINE, by), { id, quiet }); applySeason(MINE.season); return; }
  if (!quiet) say("Loading…");
  try { const [t, s] = await Promise.all([lookup(`team?id=${id}`), lookup(`history?id=${id}`).catch(() => null)]); reprice(t.prices); applyTeam(FPL.readTeam(t, by), { id, quiet }); applySeason(s); }
  catch (x) { if (quiet) return; say(x.none === false || x.message.startsWith("Only") || x.message.startsWith("That's a lot") ? x.message : ""); if ($("team-msg").textContent) return; $("paste").hidden = false; $("teambox").open = true; $("paste-msg").textContent = "This copy of the site can't contact FPL by itself, so copy the team over:"; $("paste-link").href = `https://fantasy.premierleague.com/api/entry/${id}/event/${D.gw - 1}/picks/`; }
}

/* ---------- matches ---------- */
function drawMatches() {
  const gw = D.gws[+$("m-gw").value], pc = v => Math.round(v * 100) + "%", nm = Object.fromEntries(D.teams.map(t => [t.short, t.name]));
  $("m-list").innerHTML = D.matches.filter(m => m.gw === gw).map(m => `<div class="mt"><p class="when">${new Date(m.ko).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p><div class="g"><div>${shirt(m.h)}${esc(nm[m.h])}<small>${pc(m.hcs)} clean sheet</small></div><b>${f1(m.hg)} – ${f1(m.ag)}</b><div>${shirt(m.a)}${esc(nm[m.a])}<small>${pc(m.acs)} clean sheet</small></div></div><div class="wdl" title="Home win, draw, away win"><i style="width:${m.p[0] * 100}%">${pc(m.p[0])}</i><i style="width:${m.p[1] * 100}%">Draw ${pc(m.p[1])}</i><i style="width:${m.p[2] * 100}%">${pc(m.p[2])}</i></div></div>`).join("");
  const k = $("tk").value, val = (t, g) => sum(teamFix[t + g] || [], m => k === "f" ? m.gf : m.ga), rows = D.teams.map(t => [t, D.gws.map((_, g) => val(t.short, g))]).sort((a, b) => (sum(b[1], v => v) - sum(a[1], v => v)) * (k === "f" ? 1 : -1));
  const col = v => { const z = Math.max(-1, Math.min(1, (v - 1.38) / .75)) * (k === "f" ? 1 : -1), a = Math.round(Math.abs(z) * 75); return `background:color-mix(in srgb,${z > 0 ? "light-dark(#4fc07f,#1c8a4c)" : "light-dark(#ff9a80,#a63a24)"} ${a}%,var(--bg))`; };
  $("ticker").innerHTML = `<tr><th class="name">Club</th>${D.gws.map(g => `<th style="text-align:center">GW${g}</th>`).join("")}<th>Total</th></tr>` + rows.map(([t, v]) => `<tr><td class="name">${esc(t.name)}</td>${v.map((x, g) => `<td style="${col(x)}">${f1(x)}<br><small style="color:inherit">${esc(fix(t.short, g))}</small></td>`).join("")}<td><b>${f1(sum(v, x => x))}</b></td></tr>`).join("");
}

/* ---------- players ---------- */
let shown = 40;
const COL = [["x0", "Next GW", p => p.x[0], f1], ["x5", "Next 5", p => near(p, 5), f1], ["price", "Price", p => p.price, v => "£" + f1(v)], ["own", "Owned", p => p.own, v => f1(v) + "%"], ["xg", "xG", p => p.xg, v => v.toFixed(2)], ["xa", "xA", p => p.xa, v => v.toFixed(2)], ["ch", "Chances created", p => p.ch || 0, v => v.toFixed(2)], ["cs", "Clean sheet", p => p.pos === "FWD" ? 0 : p.cs, v => Math.round(v * 100) + "%"], ["xgc", "xGC", p => p.xgc, v => v.toFixed(2)], ["dc", "Defcon chance", p => p.dc, v => Math.round(v * 100) + "%"], ["bonus", "Bonus", p => p.bonus, v => v.toFixed(2)], ["mins", "Minutes", p => p.mins, v => v], ["pts", "Season pts", p => p.pts, v => v], ["val", "Next 5 per £m", p => near(p, 5) / p.price, v => v.toFixed(2)]];
function drawPlayers() {
  const q = flat($("q").value.trim()), max = parseFloat($("f-max").value) || 99, c = COL.find(c => c[0] === $("f-sort").value);
  const L = D.players.filter(p => (!$("f-pos").value || p.pos === $("f-pos").value) && (!$("f-team").value || p.team === $("f-team").value) && p.price <= max && (!q || flat(p.full + " " + p.name).includes(q))).sort((a, b) => c[2](b) - c[2](a));
  $("ptab").innerHTML = `<tr><th class="name">Player</th>${COL.map(c => `<th>${c[1]}</th>`).join("")}</tr>` + L.slice(0, shown).map(p => `<tr data-player="${p.id}"><td class="name"><b>${who(p)}</b>${p.news ? ' <span class="flag" title="' + esc(p.news) + '">!</span>' : ""}<br><small>${p.team} ${p.pos}, ${esc(fix(p.team, 0))}</small></td>${COL.map(c => `<td>${c[3](c[2](p))}</td>`).join("")}</tr>`).join("");
  $("more").hidden = L.length <= shown;
}

/* ---------- news ---------- */
let nk = "";
function drawNews() {
  const lab = { "": "All", injury: "Injuries", transfer: "Transfers", training: "Training", news: "Other" };
  $("n-tabs").innerHTML = Object.entries(lab).map(([k, v]) => `<button type="button" class="q" data-k="${k}" aria-pressed="${k === nk}">${v}</button>`).join("");
  // Training news is listed by player: who missed a session and who is back
  const T = Object.entries(N.training || {}).map(([id, t]) => ({ ...t, p: by.get(+id) })).filter(t => t.p).sort((a, b) => a.date < b.date ? 1 : -1);
  if (nk === "training") $("n-list").innerHTML = `<p>From headlines of the last 4 days. If a player has missed training since the last match and FPL shows no flag, the model takes 75% as the chance of being available.</p>` + (T.map(t => li(`${who(t.p)} <small>${t.p.team}</small>`, `<span${t.s === "missed" ? ' class="flag"' : ""}>${t.s === "missed" ? "Missed training" : "Back in training"}</span>. <a href="${/^https:\/\//.test(t.url) ? esc(t.url) : "#news"}" rel="noopener">${esc(t.title)}</a>, ${new Date(t.date).toLocaleDateString([], { day: "numeric", month: "short" })}`, f1(t.p.x[0]))).join("") || "<p>No training news right now.</p>");
  else $("n-list").innerHTML = N.items.filter(i => !nk || i.kind === nk).slice(0, 40).map(i => { const ps = (i.players || []).map(x => by.get(x)).filter(Boolean); return `<div class="li"><div><strong><a href="${/^https:\/\//.test(i.url) ? esc(i.url) : "#news"}" rel="noopener">${esc(i.title)}</a></strong><small>${esc(i.source)}, ${new Date(i.date).toLocaleDateString([], { day: "numeric", month: "short" })}${ps.length ? ". Next gameweek: " + ps.map(p => `${who(p)} ${f1(p.x[0])} pts`).join(", ") : ""}</small></div></div>`; }).join("") || "<p>Nothing here yet.</p>";
  $("n-err").textContent = N.errors && N.errors.length ? `Not reached in the last update: ${N.errors.map(e => e.split(":")[0]).join(", ")}.` : "";
  $("n-out").innerHTML = D.players.filter(p => p.news && p.own >= .5).sort((a, b) => b.own - a.own).slice(0, 40).map(p => li(`${who(p)} <small>${p.team}</small>`, `<span class="flag">${esc(p.news)}</span>, owned by ${p.own}%`, f1(p.x[0]))).join("");
}

/* ---------- accuracy ---------- */
function partTable(now, last) {
  if (!now) return ""; const L = new Map((last || []).map(p => [p.name, p])), g = p => p ? (p.gain > 0 ? p.gain.toFixed(1) + "%" : "None") : "";
  return `<h3>Each prediction on its own</h3><p>How much error the model removes compared with a simple guess: the player's own recent average, or the league average for goals conceded, clean sheets and defensive points. Players who played.</p><div class="scroll"><table><thead><tr><th class="name">Prediction</th><th>Predicted average</th><th>Actual average</th><th>Error removed, this season</th><th>Error removed, last season</th></tr></thead><tbody>${now.map(p => `<tr><td class="name">${p.name}</td><td>${p.predicted.toFixed(2)}</td><td>${p.actual.toFixed(2)}</td><td>${g(p)}</td><td>${g(L.get(p.name))}</td></tr>`).join("")}</tbody></table></div>`;
}
function drawModel() {
  const A = D.accuracy; if (!A) return; const a = A["2026-27"], b = A["2025-26"], r = a["regular starters"], t = a["average points of top-15 picks"], rb = b["regular starters"], tb = b["average points of top-15 picks"], NAME = { xpts: "This model", fpl: "FPL's own forecast", form: "Recent form" };
  const bars = (o, ks) => { const m = Math.max(...ks.map(k => o[k])); return `<div class="bars">${ks.map(k => `<span>${NAME[k]}</span><div class="${k === "xpts" ? "me" : ""}" style="width:${o[k] / m * 100}%">${o[k].toFixed(2)}</div>`).join("")}</div>`; }, mae = (x, ks) => Object.fromEntries(ks.map(k => [k, x[k].mae]));
  $("a-title").textContent = t.xpts > t.fpl ? "It picks better players than FPL's own forecast" : "How accurate is it?";
  const l = D.learned, learnt = l ? `<p>The model relearns every day from all finished matches, so far up to gameweek ${l.gw}${l.left ? `, with ${l.left} of its matches still to come` : ""}.${A.through ? ` The test below covers gameweeks 2 to ${A.through} and is repeated after each gameweek.` : ""}</p>` : "";
  $("acc").innerHTML = `${learnt}<p>Every past gameweek was predicted using only what was known before its deadline.</p><h3>Average points scored by its top 15 picks this season</h3>${bars(t, ["xpts", "fpl", "form"])}<h3>Average miss per regular starter this season, in points</h3><p>Lower is better. ${r.n.toLocaleString()} predictions.</p>${bars(mae(r, ["xpts", "fpl", "form"]), ["xpts", "fpl", "form"])}<h3>Last season, average points of its top 15 picks</h3>${bars(tb, ["xpts", "form"])}<p>FPL's old forecasts for last season weren't saved properly, so they can't be compared.</p><p>A single player's score is mostly luck in any one week. Expect misses of about two points either way. The value shows over many picks.</p>${partTable(a.parts, b.parts)}`;
}

/* ---------- start ---------- */
const ONLINE = !!(window.FPL_CONFIG || {}).supabaseUrl, VIEWS = ["home", "best-xi", "my-team", "live", "league", "matches", "players", "news", "model"].filter(v => v !== "league" || ONLINE);      // leagues need the shared database
function route() { const h = location.hash.slice(1), v = VIEWS.includes(h) ? h : T.example ? "home" : "my-team";      // people who have loaded a team go straight to it
  VIEWS.forEach(x => $("v-" + x).hidden = x !== v); document.querySelectorAll("nav a").forEach(a => a.hash === "#" + v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")); if (ONLINE) v === "league" ? Friends.open() : Friends.close(); v === "live" ? LivePage.open() : LivePage.close(); LivePage.wake(); }
/* Time left to the next deadline, counted down in the header. */
function clock() {
  const next = D.gws.find(g => Date.parse(D.deadlines[g]) > Date.now()); if (!next) { $("deadline").textContent = ""; return; } const t = new Date(D.deadlines[next]), m = Math.ceil((t - Date.now()) / 6e4), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24;
  $("deadline").innerHTML = `GW${next} deadline <b>${d ? `${d}d ${h}h` : h ? `${h}h ${m % 60}m` : `${m} min`}</b>`; $("deadline").title = t.toLocaleString([], { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}
/* Sign-in box. in: sign in, up: new account, forgot: ask for a reset link, new: choose a new password after opening that link. */
let av = "in";
function authView(v) {
  av = v; const s = Store.state, mail = v !== "new", pw = v !== "forgot";
  $("au-t").textContent = { in: "Sign in", up: "Create an account", forgot: "Reset your password", new: "Choose a new password" }[v]; $("au-go").textContent = { in: "Sign in", up: "Create account", forgot: "Email me a reset link", new: "Save password" }[v];
  $("au-g").hidden = !s.google || !mail || v === "forgot"; $("au-or").hidden = $("au-g").hidden || !s.email; $("au-why").hidden = v === "forgot" || v === "new"; $("au-e").hidden = !mail || !s.email; $("au-pw").hidden = !pw || !s.email; $("au-go").hidden = $("au-alt").hidden = !s.email; $("au-alt").hidden ||= v === "new";
  $("au-m").disabled = $("au-e").hidden; $("au-p").disabled = $("au-pw").hidden; $("au-p").minLength = v === "in" ? 0 : 8; $("au-p").autocomplete = v === "in" ? "current-password" : "new-password"; $("au-pl").textContent = v === "in" ? "Password" : "Password, at least 8 characters";
  $("au-new").textContent = v === "in" ? "Create an account" : "I already have an account"; $("au-forgot").hidden = v !== "in"; $("au-msg").textContent = ""; if (!$("auth").open) $("auth").showModal();
}
function signInBox() {
  $("signin").onclick = () => authView("in"); $("au-x").onclick = () => $("auth").close(); $("au-g").onclick = () => Store.signIn(); $("au-new").onclick = () => authView(av === "in" ? "up" : "in"); $("au-forgot").onclick = () => authView("forgot");
  $("au-f").onsubmit = async e => {
    e.preventDefault(); const m = $("au-m").value.trim(), p = $("au-p").value, v = av; $("au-go").disabled = true; $("au-msg").textContent = "Working…"; let r;
    try { r = v === "forgot" ? await Store.forgot(m) : v === "new" ? await Store.newPassword(p) : await Store.withEmail(m, p, v === "up"); } catch (x) { r = "Couldn't reach the sign-in service. Check your connection and try again."; }
    $("au-go").disabled = false; $("au-msg").textContent = r; if (!r) $("auth").close();
  };
}
function boot(state) {
  by = new Map(D.players.map(p => [p.id, p])); W = Math.min(6, D.gws.length);
  for (const m of D.matches) { const g = D.gws.indexOf(m.gw); (teamFix[m.h + g] ??= []).push({ opp: m.a, home: 1, gf: m.hg, ga: m.ag, ko: m.ko }); (teamFix[m.a + g] ??= []).push({ opp: m.h, home: 0, gf: m.ag, ga: m.hg, ko: m.ko }); }
  const opt = D.gws.map((g, i) => `<option value="${i}">${g}`).join(""); $("xi-gw").innerHTML = opt; $("m-gw").innerHTML = opt;
  $("f-team").innerHTML += D.teams.map(t => `<option value="${t.short}">${esc(t.name)}`).join(""); $("f-sort").innerHTML = COL.map(c => `<option value="${c[0]}">${c[1]}`).join("");
  clock(); setInterval(clock, 30000);
  $("upd").textContent = `Updated ${new Date(D.updated).toLocaleString([], { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}.`;
  T = { ...blank(), ...example() }; const saved = unpack(state && state.T) || unpack(Store.local()) || unpack((() => { try { return JSON.parse(localStorage.getItem("fpl-team")); } catch (e) { return null; } })()); if (saved) T = saved;
  const w = D.wildcard; $("wc-sub").textContent = `The best 15 for gameweeks ${D.wc[0]} to ${D.wc[1]}, costing £${f1(w.cost)}m.`;
  $("wc").innerHTML = w.squad.map(i => by.get(i)).sort((a, b) => FPL.ORDER.indexOf(a.pos) - FPL.ORDER.indexOf(b.pos)).map(p => li(who(p), `${p.team}, £${f1(p.price)}m`, f1(near(p, 6)))).join("");
  if (ONLINE) Friends.init({ D, by, esc, shirt, ask: lookup }); else document.querySelector('nav a[href="#league"]').remove();
  LivePage.init({ esc, pitch, shirt, ask: lookup, changed: liveNow, watching: () => !$("v-my-team").hidden && !!SE, team: () => T.example ? null : T.id,
    squad: gw => SEASON && SEASON.of === T.id ? played(gw) : null, club: t => (D.teams.find(x => x.short === t) || { name: t }).name,
    gone: () => { VIEWS.splice(VIEWS.indexOf("live"), 1); $("nav-live").remove(); $("v-live").hidden = true; route(); } });      // copies of the site that can't reach FPL have no Live page
  if (!ONLINE) $("hm-league").remove(); Home.draw({ D, by, esc, f1, who, fix, pitch, shirt });
  $("hm-f").onsubmit = e => { e.preventDefault(); $("tid").value = $("hm-id").value; location.hash = "my-team"; $("load").requestSubmit(); }; $("hm-how").onclick = () => $("idopen").click(); $("hm-go").onclick = () => { scrollTo(0, 0); $("hm-id").focus({ preventScroll: true }); };
  drawXI(); drawTeam(); drawSeason(); drawMatches(); drawPlayers(); drawNews(); drawModel(); route();
  $("xi-gw").onchange = drawXI; $("m-gw").onchange = $("tk").onchange = drawMatches; for (const i of ["q", "f-pos", "f-team", "f-max", "f-sort"]) $(i).addEventListener("input", () => { shown = 40; drawPlayers(); }); $("more").onclick = () => { shown += 60; drawPlayers(); };
  $("n-tabs").onclick = e => { const b = e.target.closest("button"); if (b) { nk = b.dataset.k; drawNews(); } };
  $("load").onsubmit = e => { e.preventDefault(); const v = $("tid").value.trim(), m = v.match(/\/entry\/(\d+)/) || v.match(/^[^\d/]*(\d+)$/); if (m) { $("tid").value = m[1]; load(m[1]); } else say(`${v ? "That doesn't look like a team ID." : "Enter your team ID first."} Tap "How to find your FPL team ID" to see where it is.`); };
  $("idopen").onclick = () => $("idbox").showModal(); $("id-x").onclick = $("id-ok").onclick = () => { $("idbox").close(); $($("v-home").hidden ? "tid" : "hm-id").focus(); }; $("idbox").onclick = e => { if (e.target === $("idbox")) $("idbox").close(); };
  $("paste-go").onclick = () => { try { applyTeam(FPL.readTeam(JSON.parse($("paste-in").value), by)); applySeason(null); $("paste-in").value = ""; } catch (x) { say(x instanceof SyntaxError ? "That doesn't look like the whole page. Select all of it, copy, and paste again." : x.message); } };
  $("bank").onchange = () => { const v = parseFloat($("bank").value); if (v >= 0) edit(() => { const m = made().pop(); if (m) m.cost = r1(m.cost + replay()[0].cash - v); else T.bank = v; }); else drawTeam(); }; $("ft").onchange = () => edit(() => T.ft = +$("ft").value);
  $("chip").onchange = () => edit(() => { const v = $("chip").value; for (const g in T.chips) if (T.chips[g] === v && half(D.gws[g]) === half(D.gws[T.g])) delete T.chips[g]; if (v) T.chips[T.g] = v; else delete T.chips[T.g]; });
  $("weeks").onclick = e => { const b = e.target.closest("button"); if (!b) return; sel = null; if (b.dataset.p) back = +b.dataset.p; else { back = null; T.g = +b.dataset.g; } drawTeam(); };
  $("tm-pitch").onclick = e => {
    const b = e.target.closest("button"); if (!b) return; const id = +b.dataset.id, r = replay()[T.g], s = by.get(sel), d = draftOf(r);
    if (d) { slot = b.dataset.slot && slot !== b.dataset.slot ? b.dataset.slot : ""; sel = b.dataset.slot || sel === id ? null : id; pickN = 12; }
    else if (s && s.id !== id && FPL.canSwap(r.l, s, by.get(id))) { const a = sel; sel = null; sub(a, id); return; }
    else sel = sel === id ? null : id;
    query = ""; drawTeam();
    if ((sel || slot) && innerWidth <= 900) { const c = $("tm-pitch").querySelector("[aria-pressed=true]"); if (c) scrollBy({ top: c.getBoundingClientRect().top - 90, behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); }      // keep the player in view above the panel
  };
  $("p-close").onclick = () => { sel = null; slot = ""; drawTeam(); }; $("p-out").onclick = () => takeOut(sel);
  $("clearall").onclick = () => { sel = null; slot = "GKP"; query = ""; pickN = 12; edit(() => { T.draft[T.g] = []; }); }; $("putback").onclick = () => { sel = null; slot = ""; edit(() => { delete T.draft[T.g]; }); };
  $("fillrest").onclick = () => { const b = $("fillrest"), was = b.textContent; b.textContent = "Working…"; b.disabled = true; setTimeout(() => {
    const r = replay()[T.g], d = draftOf(r), c = view(r), ids = d && FPL.hit(D.players, T.g, c.to, d.money, d.own, { keep: d.L, tries: r.own ? 10 : 5, chips: r.own ? {} : T.chips }); b.disabled = false; b.textContent = was;
    if (ids) { sel = null; slot = ""; edit(() => become(r, ids)); } else if (d) $("tm-help").textContent = "No squad with these players fits your budget. Take someone expensive out and try again.";
  }, 30); };
  $("p-cap").onclick = () => own(L => { if (L.v === sel) L.v = L.c; L.c = sel; }); $("p-vice").onclick = () => own(L => { L.v = sel; });
  $("p-subs").onclick = e => { const b = e.target.closest("[data-sub]"); if (b) { const a = sel; sel = null; sub(a, +b.dataset.sub); } };
  $("p-q").oninput = () => { query = $("p-q").value; const r = replay()[T.g], d = draftOf(r); if (d) { pickN = 12; if (slot) drawPicks(r, d); return; } const o = by.get(sel); if (o) drawTargets(replay()[T.g], o); };
  $("p-list").onclick = e => { const a = e.target.closest("[data-add],[data-psort],[data-pmore]"); if (a) { if (a.dataset.add) return pickIn(+a.dataset.add); if (a.dataset.psort) pickBy = a.dataset.psort; else pickN += 20; const r = replay()[T.g]; return drawPicks(r, draftOf(r)); } const b = e.target.closest("[data-in]"); if (b) { const o = sel; sel = null; query = ""; edit(() => buy(o, +b.dataset.in)); } };
  $("el").onclick = e => { const b = e.target.closest("[data-on]"); if (b) { sel = null; sub(+b.dataset.on, +b.dataset.off); } };
  $("made").onclick = e => {
    const b = e.target.closest("button"); if (!b) return; const pick = (L, k) => k === "all" ? L : L.filter(m => `${m.out},${m.in}` === k); sel = null;
    if (b.dataset.rev) edit(() => pick(made(), b.dataset.rev).reverse().forEach(drop)); else if (b.dataset.no) edit(() => pick(replay()[0].moves, b.dataset.no).forEach(drop)); else { madeMsg = settle(pick(replay()[0].moves, b.dataset.save)); if (madeMsg) drawTeam(); }
  };
  $("best").onclick = () => edit(() => { if (T.chips[T.g] !== "fh") delete T.lines[T.g]; else if (T.fh[T.g]) T.fh[T.g].line = null; });
  addEventListener("click", e => { const f = e.target.closest?.("[data-fund]"), b = e.target.closest?.("[data-player]"); if (f) openFund(...f.dataset.fund.split(",").map(Number)); else if (b) openCard(+b.dataset.player); });
  const plans = () => T.chips[T.g] === "fh" ? "your Free Hit squad" : "your plan";
  const trade = e => {
    const f = e.target.closest("[data-fsort]"); if (f) { fundBy = f.dataset.fsort; return openFund(...fundFor); }
    const b = e.target.closest("[data-buy],[data-pick],[data-both],[data-add],[data-cut]"); if (!b) return; $("pbox").close(); location.hash = "my-team"; back = null; query = "";
    if (b.dataset.add) return pickIn(+b.dataset.add); if (b.dataset.cut) return takeOut(+b.dataset.cut);
    if (b.dataset.pick) { sel = +b.dataset.pick; drawTeam(); setTimeout(() => $("tm-pitch").scrollIntoView({ block: "start" }), 50); return; }
    const [o, i, o2, i2] = (b.dataset.buy || b.dataset.both).split(",").map(Number), nm = (x, y) => `${by.get(y).name} for ${by.get(x).name}`; sel = null; edit(() => { buy(o, i); if (o2) buy(o2, i2); }); const t = o2 ? `${nm(o, i)} and ${nm(o2, i2)} are now in ${plans()} for gameweek ${D.gws[T.g]}.` : `${nm(o, i)} is now in ${plans()} for gameweek ${D.gws[T.g]}.`; say(t); $("mk-note").textContent = `${t} ${$("mk-note").textContent}`;
  };
  $("pb").onclick = $("mk-list").onclick = trade; $("pb-x").onclick = () => $("pbox").close(); $("pbox").onclick = e => { if (e.target === $("pbox")) $("pbox").close(); };
  $("mk-pos").onchange = () => { mk.pos = $("mk-pos").value; mk.out = 0; mk.n = 10; drawMarket(replay()[T.g]); }; $("mk-out").onchange = () => { mk.out = +$("mk-out").value; mk.pos = ""; mk.n = 10; drawMarket(replay()[T.g]); }; $("mk-more").onclick = () => { mk.n += 20; drawMarket(replay()[T.g]); };
  $("sugg").onclick = e => { if (e.target.closest("[data-all]")) return $("market").scrollIntoView({ block: "start" }); const h = e.target.closest("[data-hit]"); if (h) { sel = null; const r = replay()[T.g]; return edit(() => { if (h.dataset.hit === "model") delete T.fh[T.g]; else T.fh[T.g] = { ids: r.before.map(p => p.id), line: null }; }); }
    const b = e.target.closest("[data-s]"); if (b) { const o = sugg[+b.dataset.s]; sel = null; edit(() => o.moves.forEach(m => buy(m.out.id, m.in.id))); } };
  $("plan").onclick = e => { const b = e.target.closest("[data-rm]"); if (b) { const [g, o, i] = b.dataset.rm.split(",").map(Number); sel = null; edit(() => drop(T.moves.find(m => !m.done && m.g === g && m.out === o && m.in === i))); } };
  const wipe = () => { const wc = made().length && T.chips[0] === "wc"; T.moves = made(); T.chips = wc ? { 0: "wc" } : {}; T.lines = {}; T.fh = {}; T.draft = {}; };      // done transfers stay, and so does the Wildcard they were made with
  const placed = () => Object.fromEntries(Object.entries(T.chips).filter(([, c]) => c !== "wc"));      // "Plan it for me" plans around these. A Wildcard has its own button
  const busy = (b, fn) => { const t = b.textContent; b.textContent = "Working…"; b.disabled = true; setTimeout(() => { try { fn(); } finally { b.textContent = t; b.disabled = false; } }, 30); };
  $("auto").onclick = () => busy($("auto"), () => { const q = replay()[0], r = FPL.plan(q.start, q.cash, Math.max(0, T.ft - q.made.length), D.players, W, { hits: $("hits").checked, sell: sells(), chips: placed() }); sel = null; edit(() => { const keepChips = placed(), hits = T.fh, picking = T.draft; wipe(); Object.assign(T.chips, keepChips); T.fh = hits; T.draft = picking; T.moves.push(...r.steps.flatMap(s => s.moves.map(m => ({ g: s.g, ...m })))); }); });
  $("wild").onclick = () => busy($("wild"), () => { const g = T.g; sel = null; edit(() => {
    T.moves = T.moves.filter(m => m.g !== g || m.done); delete T.lines[g]; const r = replay()[g], to = view(r).to, { own, money } = purse(r), n = new Map(FPL.wild(r.squad, r.bank, D.players, g, to, sells(), T.chips).map(m => [m.out, m.in]));      // the best squad reached from their own, then the best one picked from nothing
    const near = r.squad.map(p => by.get(n.get(p.id) || p.id)); become(r, FPL.hit(D.players, g, to, money, own, { seed: near, tries: 5, chips: T.chips }) || near.map(p => p.id));
  }); });
  $("undo").onclick = () => { if (past.length) { T = JSON.parse(past.pop()); sel = null; keep(); drawTeam(); } }; $("clear").onclick = () => { sel = null; edit(wipe); };
  signInBox(); $("signout").onclick = () => Store.signOut();
  let stale = Date.now() - Date.parse(D.updated) > 40 * 36e5 ? `These predictions are from ${new Date(D.updated).toLocaleDateString([], { day: "numeric", month: "long" })}. The daily update hasn't come through since.` : "";
  const notice = t => { $("notice").hidden = !t; $("notice-t").textContent = t || ""; }; notice(stale);
  $("notice-x").onclick = () => { Store.state.notice = stale = ""; notice(""); };
  const twice = (b, ask, go, sorry) => b.onclick = async () => { const t = b.dataset.t ||= b.textContent, reset = () => { b.dataset.sure = ""; b.textContent = t; }; if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = ask; setTimeout(reset, 5000); return; } try { await go(); reset(); } catch (e) { say(sorry); } };
  twice($("erase"), "Tap again to delete everything saved", async () => { await Store.erase(); T = { ...blank(), ...example() }; past = []; SE = null; sel = null; back = null; drawTeam(); drawSeason(); }, "Your saved data couldn't be deleted. Try again.");
  twice($("unaccount"), "Tap again to delete your account for good", async () => { await Store.deleteAccount(); location.reload(); }, "Your account couldn't be deleted. Try again.");
  /* Start with whatever is saved, then let the account's copy take over, then refresh the squad itself from FPL. */
  const fresh = () => { if (MINE && (T.example || String(T.id) === String(MINE.id))) load(String(MINE.id), true); else if (T.id) { $("tid").value = T.id; load(String(T.id), true); } };
  Store.init(s => { $("acct").textContent = s.who && s.who.name ? `${s.who.name}. ${s.note}` : s.note; $("signin").hidden = !s.canSignIn || !!s.who; $("signout").hidden = $("unaccount").hidden = s.mode !== "account"; notice(s.notice || stale); if (ONLINE) Friends.state(s); if (s.recovery && !$("auth").open) authView("new"); }, theirs => { const u = unpack(theirs); if (u) { T = u; past = []; } else if (!theirs) T = { ...blank(), ...example() }; sel = null; drawTeam(); fresh(); });
  fresh();
  addEventListener("hashchange", () => { route(); scrollTo(0, 0); showNext(); }); document.fonts?.ready.then(showNext);
  self.claude?.hot?.snapshot?.(() => ({ T: T.example ? null : pack() }));
}
const get = f => fetch(f, { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
const start = s => Promise.all([get("data.json"), get("news.json").catch(() => ({ items: [], errors: [] })), get("team.json").catch(() => null), get("results.json").catch(() => null)]).then(([d, n, m, res]) => { if (!sound(d)) throw new Error("damaged data file"); D = ahead(d); N = n; MINE = m; R = res; boot(s); }).catch(e => { console.error(e); $("xi-sub").textContent = "The predictions didn't load. Refresh the page to try again."; });
self.claude?.hot?.ready ? self.claude.hot.ready(start) : start(self.claude?.hot?.data);
}
