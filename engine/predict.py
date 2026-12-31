"""Train on everything up to now, predict the next gameweeks, and write site/data.json."""
import argparse, datetime as dt, json, os, re
import lightgbm as lgb, numpy as np, pandas as pd
from scipy.special import expit, logit
from scipy.stats import poisson
import data, points, solver
from goals import GoalsModel

HORIZON = 8
UNKNOWN = [0, 0, .1, .2, .3, .4, .5, .6]       # no return date given: gradually more likely to be back

def return_date(news, today):
    m = re.search(r"(?:Expected back|Suspended until) (\d{1,2}) (\w{3})", str(news))
    if not m: return None
    d = dt.datetime.strptime(f"{m[1]} {m[2]} {today.year}", "%d %b %Y")
    if d.date() < today - dt.timedelta(days=60): d = d.replace(year=today.year + 1)
    return pd.Timestamp(d, tz="UTC")

FADE = [(-.07, .86), (-.16, .76), (-.17, .70), (-.20, .66), (-.22, .66), (-.23, .64), (-.23, .62)]
def comeback(train, live, gw):
    """How likely a player who is out or doubtful now is to play one to seven gameweeks later, learned from every player since 2023-24.
    Each past row is paired with two random later gameweeks, and only with ones already played. No row in a later gameweek counts as not playing."""
    skip = {"home", "xgf", "xga", "cs_p", "gw"}; cols = [c for c in live["cols"] if c not in skip] + ["peak", "av_l1", "av_l3", "out_pos", "depth_av", "rival", "avail", "step"]
    one = lambda d: d.drop_duplicates(["season", "gw", "code"]); mins = train.groupby(["season", "gw", "code"]).minutes.sum(); last = train.groupby("season").gw.max(); rng = np.random.default_rng(3)
    H = one(train[train.t >= 100]); draw = np.array([rng.permutation(np.arange(1, HORIZON))[:2] for _ in range(len(H))]); T = pd.concat([H.assign(step=draw[:, i]) for i in (0, 1)]); T["to"] = T.gw + T.step; T = T[T.to <= T.season.map(last)]
    y = mins.reindex(pd.MultiIndex.from_arrays([T.season, T.to, T.code])).fillna(0).to_numpy() > 0; now = live["rows"].t.iloc[0]
    m = lgb.LGBMClassifier(**points.booster("binary", 300)).fit(T[cols], y, sample_weight=.75 ** (now // 100 - T.t // 100)); X = one(live["rows"])
    return pd.concat([pd.Series(m.predict_proba(X.assign(step=k)[cols])[:, 1], pd.MultiIndex.from_product([X.code, [gw + k]])) for k in range(1, HORIZON)])

def fade(R, avail, gw, back=None):
    """The chance of playing two to eight gameweeks from now. Form says who plays next, but regulars get injured or dropped later on, and others get in.
    FADE holds a and b in logit(later) = a + b x logit(next), one pair for each week ahead, fitted on forecasts made in 2024-25, 2025-26 and 2026-27. All parts of the forecast follow the chance of playing."""
    step = (R.gw - gw).to_numpy(); av = np.asarray(avail, float); base = (R.p_play / np.clip(av, 1e-6, None)).clip(0, 1).to_numpy(); go = (step > 0) & (av > 0) & (base > 0)
    a, b = np.array([(0, 1)] + FADE)[np.clip(step, 0, len(FADE))].T; new = expit(a + b * logit(base.clip(.003, .997))); k = np.where(go, new / base.clip(1e-6), 1)
    if back is not None: known = back.reindex(pd.MultiIndex.from_arrays([R.code, R.gw])).to_numpy(); k = np.where((step > 0) & ~np.isnan(known) & (R.p_play > .02), known / R.p_play.clip(lower=.02), k)
    cols = ["p_play", "p60", "xmins", "xg", "xa", "cs", "saves", "xbonus", "p_dc", "chances", "pts_built", "pts_direct", "xpts"]; R[cols] = R[cols].mul(k, axis=0); return R

def avail_for(row, step, kickoff, back):
    if row.status == "u": return 0.0
    if row.status in ("a", "d") : return row.avail if step == 0 else 1 - (1 - row.avail) * .4 ** step
    if back is not None: return .9 if kickoff >= back else 0.0
    return 0.0 if row.status == "n" and step == 0 else UNKNOWN[min(step, 7)]

def training(D, cur, file, now):
    """Players whose latest training news is newer than their club's last match, because a match already shows who was fit.
    FPL's own flag wins. Only for a player without one, a missed session counts as FPL's mildest warning: 75% likely to be available.
    That is a rule, not something learned: no archive says who trained in past seasons."""
    T = json.load(open(file)).get("training", {}) if file and os.path.exists(file) else {}; M = D["matches"]; M = M[(M.season == data.LIVE) & (M.kickoff < now)]
    last = pd.concat([M.groupby(k).kickoff.max() for k in ("home", "away")]).groupby(level=0).max(); when = {i: pd.Timestamp(t["date"]) for i, t in T.items()}
    keep = {i: T[str(i)] for i, c in zip(cur.id, cur.team) if str(i) in T and now - when[str(i)] < pd.Timedelta("4D") and (c not in last.index or when[str(i)] > last[c])}
    return keep, cur.id.isin([i for i, t in keep.items() if t["s"] == "missed"]) & cur.status.eq("a")

def build(D, today, news=None):
    M, gw = D["matches"], D["next_gw"]; S = data.LIVE; hist = points.add_team(points.add_targets(D["players"]), M)
    s = data.freshen(D["snaps"][max(D["done"])]); pl = D["live_players"].set_index("player_id")
    cur = s[(s.status != "u") & s.id.isin(pl.index)].copy()
    cur["code"] = cur.id.map(pl.player_code); cur["pos"] = cur.id.map(pl.position).map(data.POS); cur["team"] = cur.id.map(pl.team_code); cur["avail"] = data.availability(cur); cur = cur.join(data.takers(cur)).join(data.crowd(s))
    D["training"], missed = training(D, cur, news, pd.Timestamp.now(tz="UTC")); cur.loc[missed, "avail"] = .75
    goals = GoalsModel().fit(M, S, gw); F = M[(M.season == S) & M.gw.between(gw, min(38, gw + HORIZON - 1))].copy(); F["ph"], F["pa"] = goals.predict(F)
    now = pd.DataFrame(dict(season=S, gw=gw, match="next", kickoff=F.kickoff.min(), code=cur.code, name=cur.web_name, pos=cur.pos, team=cur.team, opp=0, home=0, value=cur.now_cost, own=cur.selected_by_percent, avail=cur.avail, pen=cur.pen, corner=cur.corner, **{c: cur[c] for c in points.CROWD}))
    now["t"] = hist[hist.season == S].t.iloc[0] // 100 * 100 + gw
    H, f = points.history(pd.concat([hist, now], ignore_index=True)); H = H.join(points.other_minutes(H, D["other"]), on=["code", "t"]); L = points.tables(hist)
    train = points.finish(points.add_tables(points.gaps(H[H.match != "next"], M, D["other"]), L)); live = H[H.match == "next"]; model = points.PointsModel(f).fit(train, first=gw == 1)
    side = pd.concat([F.assign(team=F.home, opp=F.away, h=1, xgf=F.ph, xga=F.pa), F.assign(team=F.away, opp=F.home, h=0, xgf=F.pa, xga=F.ph)])[["gw","match","kickoff","team","opp","h","xgf","xga"]].rename(columns={"h": "home"})
    X = live.drop(columns=["gw","match","kickoff","opp","home","xgf","xga"]).merge(side, on="team")
    info = cur.set_index("code"); back = {c: return_date(n, today) for c, n in info.news.items()}
    X["avail"] = [avail_for(info.loc[c], g - gw, k, back[c]) for c, g, k in zip(X.code, X.gw, X.kickoff)]
    # later weeks: "just back from injury" follows our own forecast of who is out
    a = X.drop_duplicates(["code", "gw"]).pivot(index="code", columns="gw", values="avail"); a[gw - 1] = live.set_index("code").av_l1; a = a.sort_index(axis=1).ffill(axis=1); k = pd.MultiIndex.from_frame(X[["code", "gw"]]); late = (X.gw > gw).to_numpy()
    X["av_l1"] = np.where(late, a.shift(1, axis=1).stack().reindex(k).to_numpy(), X.av_l1); X["av_l3"] = np.where(late, a.shift(1, axis=1).T.rolling(3, min_periods=1).mean().T.stack().reindex(k).to_numpy(), X.av_l3)
    X = points.finish(points.add_tables(X, L)); X["gw"] = X.gw.astype(int); X = points.gaps(X, M, D["other"])
    X.loc[X.gw > gw, points.CUPS + ["load7", "load14"]] = np.nan      # cup minutes before a later gameweek aren't known yet
    # the week's transfers say something about the next gameweek only, so a second model without them does the later ones
    late = X.gw > gw; R = pd.concat([model.predict(X[~late]), points.PointsModel(f, crowd=False).fit(train).predict(X[late])]) if late.any() else model.predict(X)
    # out or doubtful now, and FPL gives no return date: how players like that came back before
    first = X[X.gw == X.groupby("code").gw.transform("min")].assign(gw=gw); hurt = [c for c, v in info.avail.items() if v < 1 and back[c] is None and info.status[c] in "di"]
    first["avail"] = first.code.map(info.avail); soon = comeback(train, dict(rows=first[first.code.isin(hurt)], cols=f + points.FX), gw) if hurt else None
    return fade(R, X.avail.reindex(R.index), gw, soon), F, goals, cur, gw, len(train)

def outcome(h, a, n=11):
    p = np.outer(poisson.pmf(range(n), h), poisson.pmf(range(n), a))     # chance of home win, draw, away win
    return [round(float(v), 3) for v in (np.tril(p, -1).sum(), np.trace(p), np.triu(p, 1).sum())]

def results(D, out):
    """What already happened this season: each player's gameweeks and totals, each club's fixtures and FPL's average score."""
    P = D["players"][D["players"].season == data.LIVE]; pl = D["live_players"]; last = max(D["done"]); S = D["teams"][D["teams"].season == data.LIVE].set_index("code").short_name
    # per gameweek: x points, m minutes, g goals, a assists, e xG, k xA. s: season totals
    week = {k: P.pivot_table(index="code", columns="gw", values=c, aggfunc="sum").reindex(columns=range(1, last + 1)) for k, c in dict(x="total_points", m="minutes", g="goals_scored", a="assists", e="expected_goals", k="expected_assists").items()}; x = week["x"]
    row = lambda k, c: [None if np.isnan(v) else round(float(v), 2) if k in "ek" else int(round(v)) for v in (week[k].loc[c] if c in week[k].index else [np.nan] * last)]
    tot = P.assign(dc=P.defensive_contribution >= P.pos.map(points.DC_LINE)).groupby("code")[["starts", "clean_sheets", "goals_conceded", "bonus", "saves", "dc", "yellow_cards", "red_cards"]].sum().rename(columns=dict(starts="st", clean_sheets="cs", goals_conceded="gc", bonus="b", saves="sv", yellow_cards="yc", red_cards="rc"))
    M = D["matches"]; M = M[(M.season == data.LIVE) & (M.gw <= last)]
    fx = {t: [", ".join([f"{S[o]} (H)" for o in m[m.home == c].away] + [f"{S[o]} (A)" for o in m[m.away == c].home]) for m in (M[M.gw == g] for g in range(1, last + 1))] for c, t in S.items()}
    G = pd.read_csv(f"{D['root']}/gameweek_summaries.csv").set_index("id"); who = pl[pl.player_code.isin(x.index)]
    J = dict(avg=[int(G.average_entry_score[g]) for g in range(1, last + 1)], open=0 if M[M.gw == last].finished.all() else last, fx=fx,      # open: a gameweek with matches still to play
              players={int(i): dict(n=n, t=S.get(t, ""), p=data.POS[q], **{k: row(k, c) for k in week}, s={k: int(round(v)) for k, v in tot.loc[c].items()}) for i, c, n, t, q in zip(who.player_id, who.player_code, who.web_name, who.team_code, who.position)})
    json.dump(J, open(out, "w"), ensure_ascii=False, separators=(",", ":"))

def check(J, old=None):
    """Stops a damaged download from reaching the site. The daily job then fails and yesterday's predictions stay up."""
    P, M, short = J["players"], J["matches"], {t["short"] for t in J["teams"]}; bad = []
    def need(ok, what): ok or bad.append(what)
    num = lambda v: isinstance(v, (int, float)) and np.isfinite(v)
    need(len(short) == 20 and all(re.fullmatch(r"[A-Z]{3}", s) for s in short), "20 clubs with three-letter codes"); need(len(P) >= 400, f"at least 400 players, got {len(P)}"); need(len({p["id"] for p in P}) == len(P), "each player once")
    need(all(p["team"] in short and p["pos"] in data.POS.values() and all(map(num, p["x"])) and all(num(p[k]) for k in ("price", "own", "xg", "xa", "cs", "dc", "mins")) for p in P), "every player complete"); need(all(3 <= p["price"] <= 20 for p in P), "prices from 3 to 20")
    need(all(-1 <= v <= 25 for p in P for v in p["x"]), "expected points from -1 to 25"); top = sorted((p["x"][0] for p in P), reverse=True)[:11]; need(20 <= sum(top) <= 150, f"a believable top 11, got {sum(top):.0f} points")
    need(all(m["h"] in short and m["a"] in short and .1 <= m["hg"] <= 6 and .1 <= m["ag"] <= 6 and abs(sum(m["p"]) - 1) < .02 for m in M), "believable match forecasts")
    if old: need(J["gw"] >= old["gw"] or J["season"] != old["season"], f"gameweek {J['gw']} not to be before {old['gw']}"); need(len(P) >= .8 * len(old["players"]), "no sudden loss of players")
    if bad: raise SystemExit("Not saved, the data looks damaged. Expected: " + "; ".join(bad))

def check_source(D):
    """The same idea for what comes in: finished matches with missing minutes or expected goals would quietly pull every prediction down."""
    P, M, bad = D["players"], D["matches"], []
    for g in sorted(D["done"])[-3:]:
        r = P[(P.season == data.LIVE) & (P.gw == g)]; per = r.groupby("match").agg(on=("minutes", lambda m: (m > 0).sum()), mins=("minutes", "sum"), xg=("expected_goals", "sum"))
        per = per.reindex(M[(M.season == data.LIVE) & (M.gw == g) & M.finished].match).fillna(0)       # only what has been played, so a half-finished gameweek is fine
        ok = (per.on >= 20) & (per.mins >= 1600); have = per.xg > 0
        if ok.mean() < .7 or have.mean() < .5: bad.append(f"gameweek {g}: {int(ok.sum())} of {len(per)} finished matches have full minutes, {int(have.sum())} have expected goals")
    if bad: raise SystemExit("Not saved, the player data looks incomplete. " + "; ".join(bad))

def export(D, out, acc=None, news=None):
    today = dt.datetime.now(dt.timezone.utc).date(); R, F, goals, cur, gw, n = build(D, today, news); gws = sorted(int(g) for g in F.gw.unique())
    T = D["teams"][D["teams"].season == data.LIVE].set_index("code"); short = T.short_name.to_dict(); r2 = lambda v: round(float(v), 2)
    piv = R.pivot_table(index="code", columns="gw", values="xpts", aggfunc="sum").reindex(columns=gws).fillna(0)
    first = R[R.gw == gw].groupby("code").agg(m=("xmins","sum"), xg=("xg","sum"), xa=("xa","sum"), cs=("cs","sum"), dc=("p_dc","sum"), sv=("saves","sum"), b=("xbonus","sum"), xgc=("xga","sum"), ch=("chances","sum"))
    L = D["players"][D["players"].season == data.LIVE]; tot = L.groupby("code").total_points.sum(); l5 = L[L.gw > gw - 6].groupby("code").total_points.sum() / 5
    players = []
    for _, c in cur.iterrows():
        if c.code not in piv.index: continue
        a = first.loc[c.code] if c.code in first.index else pd.Series(0, first.columns)
        players.append(dict(id=int(c.id), name=c.web_name, full=f"{c.first_name} {c.second_name}", team=short[c.team], pos=c.pos, price=float(c.now_cost), own=float(c.selected_by_percent), st=c.status, news="" if pd.isna(c.news) else c.news,
            pts=int(tot.get(c.code, 0)), form=r2(l5.get(c.code, 0)), x=[r2(v) for v in piv.loc[c.code]], mins=round(float(a.m)), xg=r2(a.xg), xa=r2(a.xa), cs=r2(a.cs), dc=r2(a.dc), sv=r2(a.sv), bonus=r2(a.b), xgc=r2(a.xgc), ch=r2(a.ch), **({"tr": D["training"][c.id]} if c.id in D["training"] else {})))
    matches = []
    for _, m in F.sort_values("kickoff").iterrows():
        p = outcome(m.ph, m.pa); matches.append(dict(gw=int(m.gw), ko=m.kickoff.isoformat(), h=short[m.home], a=short[m.away], hg=r2(m.ph), ag=r2(m.pa), p=p, hcs=r2(np.exp(-m.pa)), acs=r2(np.exp(-m.ph))))
    rt = goals.ratings(data.LIVE); rt = rt[rt.team.isin(short)]
    G = pd.read_csv(f"{D['root']}/gameweek_summaries.csv").set_index("id").deadline_time
    played = D["matches"]; played = played[(played.season == data.LIVE) & (played.gw == max(D["done"]))]
    J = dict(updated=dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes"), season=data.LIVE, gw=gw, gws=gws, deadlines={g: G[g] for g in gws}, trained_on=n, learned=dict(gw=int(max(D["done"])), left=int((~played.finished).sum())),
        teams=[dict(short=short[c], name=T.name[c], att=r2(a), dfn=r2(d)) for c, a, d in rt.itertuples(index=False)], players=players, matches=matches)
    idx = [dict(p, x={g: v for g, v in zip(gws, p["x"])}) for p in players]
    J["best"] = {g: solver.best_squad(idx, [g]) for g in gws}
    for g, b in J["best"].items():      # a star who costs too much for the best team: also find the best team with him, so the page can show the difference
        star = next((p for p in sorted(idx, key=lambda p: -p["x"][g])[:3] if p["id"] not in b["xi"]), None)
        if not star: continue
        t = solver.best_squad(idx, [g], must=[star["id"]])
        if t["xpts"] >= b["xpts"]: J["best"][g] = t      # equally good, so take the star
        else: b["star"] = dict(id=star["id"], **t)
    J["wildcard"] = solver.best_squad(idx, gws[:6])
    old = json.load(open(out)) if os.path.exists(out) else {}; tests = [old.get("accuracy"), json.load(open(acc)) if acc and os.path.exists(acc) else None]
    if any(tests): J["accuracy"] = max(filter(None, tests), key=lambda a: a.get("through", 0))      # the newest one: the daily job saves data.json but not accuracy.json
    check(J, old)
    os.makedirs(os.path.dirname(out), exist_ok=True); json.dump(J, open(out, "w"), ensure_ascii=False, separators=(",", ":")); return J

if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--fresh", action="store_true"); a.add_argument("--out", default="../site/data.json"); a.add_argument("--accuracy", default="../site/accuracy.json"); a.add_argument("--news", default="../site/news.json"); o = a.parse_args()
    D = data.load(o.fresh); check_source(D); J = export(D, o.out, o.accuracy, o.news); results(D, os.path.join(os.path.dirname(o.out), "results.json")); N = {p["id"]: p for p in J["players"]}
    print("GW", J["gw"], "players", len(J["players"]), "trained on", J["trained_on"], "rows")
    for p in sorted(J["players"], key=lambda p: -p["x"][0])[:20]: print(p["name"], p["team"], p["pos"], p["price"], p["x"][:4], "xG", p["xg"], "xA", p["xa"], "mins", p["mins"], p["news"])
    for m in J["matches"][:10]: print(m["h"], m["hg"], "-", m["ag"], m["a"], m["p"])
    b = J["best"][J["gw"]]; print("best", b["xpts"], b["cost"], [N[i]["name"] for i in b["xi"]], "C", N[b["captain"]]["name"])
    w = J["wildcard"]; print("wildcard", w["cost"], [N[i]["name"] for i in w["squad"]]); print(sorted(((t["att"], t["dfn"], t["short"]) for t in J["teams"]), reverse=True))
