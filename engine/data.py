"""Download and normalise FPL data into one table: one row per player per match.

Sources (both public GitHub repositories):
  vaastav/Fantasy-Premier-League  - completed seasons 2022-23 .. 2025-26
  olbauday/FPL-Core-Insights      - live season, refreshed 07:30 and 17:30 UTC

Rule that everything downstream relies on: `value`, `own` and `fpl_xp` in a row
are what was known BEFORE that gameweek's deadline. The live-season source saves
its snapshots after each gameweek, so those columns are taken from the previous
gameweek's snapshot.
"""
import glob, json, os, tarfile, urllib.request
import numpy as np, pandas as pd

CACHE = os.environ.get("FPL_CACHE", "/tmp/fpl_cache")
PAST = ["2022-23", "2023-24", "2024-25", "2025-26"]
LIVE, LIVE_DIR = "2026-27", "2026-2027"
PREV, PREV_DIR = "2025-26", "2025-2026"
OTHER_DIRS = {PREV: PREV_DIR, LIVE: LIVE_DIR}      # seasons with cup and European matches
STAT_DIRS = {"2024-25": "2024-2025", PREV: PREV_DIR, LIVE: LIVE_DIR}     # seasons with shot, chance and tackle counts
V = "https://raw.githubusercontent.com/vaastav/Fantasy-Premier-League/master/data"
CORE = "https://codeload.github.com/olbauday/FPL-Core-Insights/tar.gz/refs/heads/main"
NUM = ["minutes","starts","total_points","goals_scored","assists","clean_sheets","goals_conceded","own_goals",
       "penalties_saved","penalties_missed","yellow_cards","red_cards","saves","bonus","bps",
       "expected_goals","expected_assists","expected_goals_conceded","influence","creativity","threat"]
DC = ["clearances_blocks_interceptions","tackles","recoveries","defensive_contribution"]
POS = {"GK":"GKP","GKP":"GKP","DEF":"DEF","MID":"MID","FWD":"FWD","Goalkeeper":"GKP","Defender":"DEF","Midfielder":"MID","Forward":"FWD"}

def _get(url, path, fresh=False):
    if fresh or not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with urllib.request.urlopen(url, timeout=300) as r: b = r.read()
        with open(path, "wb") as f: f.write(b)
    return path

def download(fresh_live=False):
    for s in PAST:
        for f in ["gws/merged_gw.csv", "teams.csv", "fixtures.csv", "players_raw.csv"]:
            _get(f"{V}/{s}/{f}", f"{CACHE}/{s}/{os.path.basename(f)}")
    tgz = _get(CORE, f"{CACHE}/core.tgz", fresh_live)
    root = f"{CACHE}/core"; stamp = f"{root}/.done3"
    if os.path.exists(stamp) and os.path.getmtime(stamp) >= os.path.getmtime(tgz): return f"{root}/data/{LIVE_DIR}"
    with tarfile.open(tgz) as t:
        for m in t:
            parts = m.name.split("/", 1)
            keep = f"data/{LIVE_DIR}/" in m.name or (f"data/{PREV_DIR}/" in m.name and m.name.endswith(("player_gameweek_stats.csv", "playermatchstats.csv", "matches.csv", f"{PREV_DIR}/players.csv"))) \
                or m.name.endswith(tuple(f"data/2024-2025/{x}/{x}.csv" for x in ("playermatchstats", "matches", "players", "playerstats")))
            if "By Tournament" in m.name: keep = any(f"data/{d}/" in m.name for d in OTHER_DIRS.values()) and "/Premier League/" not in m.name and m.name.endswith(("/matches.csv", "/playermatchstats.csv"))
            if not m.isfile() or len(parts) < 2 or not keep or not m.name.endswith(".csv") or ".." in m.name: continue
            out = os.path.join(root, parts[1]); os.makedirs(os.path.dirname(out), exist_ok=True)
            with open(out, "wb") as f: f.write(t.extractfile(m).read())
    open(stamp, "w").close()
    return f"{root}/data/{LIVE_DIR}"

def past_season(s):
    d = f"{CACHE}/{s}"
    g = pd.read_csv(f"{d}/merged_gw.csv", low_memory=False)
    t = pd.read_csv(f"{d}/teams.csv"); fx = pd.read_csv(f"{d}/fixtures.csv")
    raw = pd.read_csv(f"{d}/players_raw.csv", low_memory=False)
    code = dict(zip(raw.id, raw.code)); tc = dict(zip(t.id, t.code))
    g = g[g.position.isin(POS)].drop_duplicates(["element", "fixture"]).copy()
    f = fx.set_index("id")
    g["home"] = g.was_home.astype(str).str.lower().eq("true").astype(int)
    h, a = g.fixture.map(f.team_h), g.fixture.map(f.team_a)
    g["team"] = np.where(g.home == 1, h, a); g["opp"] = np.where(g.home == 1, a, h)
    g["team"] = g.team.map(tc); g["opp"] = g.opp.map(tc)
    g["code"] = g.element.map(code); g["pos"] = g.position.map(POS); g["gw"] = g.GW
    g["value"] = g.value / 10
    tot = g.drop_duplicates(["GW", "element"]).groupby("GW").selected.sum()   # every manager owns 15 players
    g["own"] = (g.selected / g.GW.map(tot) * 1500).clip(upper=100)
    g["fpl_xp"] = pd.to_numeric(g.xP, errors="coerce") / g.groupby(["GW", "element"]).fixture.transform("size")
    g["season"] = s; g["match"] = s + "_" + g.fixture.astype(str)
    for c in NUM + DC:
        g[c] = pd.to_numeric(g[c], errors="coerce") if c in g else np.nan
    fx = fx[fx.event.notna()]
    m = pd.DataFrame(dict(season=s, gw=fx.event.astype(int), match=s + "_" + fx.id.astype(str), kickoff=fx.kickoff_time,
        home=fx.team_h.map(tc), away=fx.team_a.map(tc), hg=fx.team_h_score, ag=fx.team_a_score, finished=fx.finished))
    names = t[["code", "name", "short_name"]].assign(season=s)
    return g[["season","gw","match","kickoff_time","code","name","pos","team","opp","home","value","own","fpl_xp"] + NUM + DC].rename(columns={"kickoff_time":"kickoff"}), m, names

def live_season(root):
    fx, rows, snaps = [], [], {}
    pl = pd.read_csv(f"{root}/players.csv")
    code = dict(zip(pl.player_id, pl.player_code)); pos = dict(zip(pl.player_id, pl.position))
    for w in range(1, 39):
        d = f"{root}/By Gameweek/GW{w}"
        f = pd.read_csv(f"{d}/fixtures.csv"); f = f[f.tournament == "prem"]; fx.append(f)
        s = pd.read_csv(f"{d}/player_gameweek_stats.csv")
        if len(s): snaps[w] = s
    fx = pd.concat(fx).drop_duplicates("match_id")
    m = pd.DataFrame(dict(season=LIVE, gw=fx.gameweek.astype(int), match=fx.match_id, kickoff=fx.kickoff_time, home=fx.home_team.astype(int),
        away=fx.away_team.astype(int), hg=fx.home_score, ag=fx.away_score, finished=fx.finished.astype(str).str.lower().eq("true")))
    done = [w for w in snaps if m[m.gw == w].finished.any()]
    for w in done:
        s = snaps[w].copy()
        p = pd.read_csv(f"{root}/By Gameweek/GW{w}/players.csv")
        s["team"] = s.id.map(dict(zip(p.player_id, p.team_code))).fillna(s.id.map(dict(zip(pl.player_id, pl.team_code))))
        prev = snaps.get(w - 1)
        if prev is not None:
            q = prev.set_index("id")
            s["value"] = s.id.map(q.now_cost); s["own"] = s.id.map(q.selected_by_percent); s["fpl_xp"] = s.id.map(q.ep_next)
        else:
            s["value"] = s.now_cost - s.cost_change_start.fillna(0); s["own"] = np.nan; s["fpl_xp"] = np.nan
        mw = m[(m.gw == w) & m.finished]
        side = pd.concat([mw.assign(team=mw.home, opp=mw.away, h=1), mw.assign(team=mw.away, opp=mw.home, h=0)])[["match","kickoff","team","opp","h"]].rename(columns={"h":"home"})
        s = s.merge(side, on="team")
        n = s.groupby("id").match.transform("size")
        if n.max() > 1:  # double gameweek: the source only has gameweek totals, so split them by match minutes
            pm = pd.read_csv(f"{root}/By Gameweek/GW{w}/playermatchstats.csv").set_index(["player_id", "match_id"]).minutes_played
            mins = pd.Series([pm.get((i, k), 0) for i, k in zip(s.id, s.match)], index=s.index)
            tot = mins.groupby(s.id).transform("sum"); share = np.where(n > 1, np.where(tot > 0, mins / tot.replace(0, 1), 1 / n), 1)
            for c in NUM + DC + ["fpl_xp"]: s[c] = s[c] * share
        s["season"] = LIVE; s["gw"] = w; s["code"] = s.id.map(code); s["pos"] = s.id.map(pos).map(POS)
        s["name"] = s.first_name.fillna("") + " " + s.second_name.fillna("")
        rows.append(s)
    g = pd.concat(rows)
    for c in NUM + DC: g[c] = pd.to_numeric(g[c], errors="coerce")
    t = pd.read_csv(f"{root}/teams.csv")
    g = g[["season","gw","match","kickoff","code","name","pos","team","opp","home","value","own","fpl_xp"] + NUM + DC]
    return g, m, t[["code","name","short_name"]].assign(season=LIVE), snaps, pl, done

def availability(s):
    """FPL status letter + percentage -> chance of being available. The letter wins: some old percentages are wrong."""
    ch = pd.to_numeric(s.chance_of_playing_next_round, errors="coerce") / 100
    return pd.Series(np.select([s.status.eq("a"), s.status.eq("d")], [1.0, ch.where(ch.between(.01, .99), .5)], 0.0), index=s.index)

FPL = "https://fantasy.premierleague.com/api/bootstrap-static/"
def freshen(s):
    """Overlay the newest injury flags, prices and ownership from FPL itself. Keeps the snapshot if FPL can't be reached."""
    try:
        with urllib.request.urlopen(urllib.request.Request(FPL, headers={"User-Agent": "Mozilla/5.0"}), timeout=60) as r: e = pd.DataFrame(json.load(r)["elements"]).set_index("id")
    except Exception as x:
        print("FPL not reached, using the last snapshot:", type(x).__name__); return s
    s = s.copy(); m = s.id.isin(e.index); k = s.id[m]
    s["news"] = s.news.astype(object)
    s.loc[m, "status"] = k.map(e.status); s.loc[m, "news"] = k.map(e.news.replace("", np.nan)); s.loc[m, "now_cost"] = k.map(e.now_cost) / 10
    for c in ORDER + ["transfers_in_event", "transfers_out_event"]: s.loc[m, c] = k.map(pd.to_numeric(e[c]))
    s.loc[m, "chance_of_playing_next_round"] = k.map(pd.to_numeric(e.chance_of_playing_next_round)); s.loc[m, "selected_by_percent"] = k.map(pd.to_numeric(e.selected_by_percent))
    print("flags and prices taken live from FPL for", int(m.sum()), "players"); return s

ORDER = ["penalties_order", "corners_and_indirect_freekicks_order"]
def takers(s): return pd.DataFrame({k: pd.to_numeric(s[c], errors="coerce").fillna(9).clip(upper=4) for k, c in zip(("pen", "corner"), ORDER)}, index=s.index)     # 1 = first choice, 4 = not a taker

def flags(root):
    """Availability and set-piece order as shown after gameweek w, i.e. what was known going into w+1. Keyed (season, gw, code)."""
    d = root.replace(LIVE_DIR, "2024-2025"); pl = pd.read_csv(f"{d}/players/players.csv"); x = pd.read_csv(f"{d}/playerstats/playerstats.csv", low_memory=False)
    out = [pd.DataFrame(dict(season="2024-25", gw=x.gw + 1, code=x.id.map(dict(zip(pl.player_id, pl.player_code))), avail=availability(x))).join(takers(x))]
    for s, d in ((PREV, root.replace(LIVE_DIR, PREV_DIR)), (LIVE, root)):
        pl = pd.read_csv(f"{d}/players.csv"); code = dict(zip(pl.player_id, pl.player_code))
        for w in range(1, 38):
            f = f"{d}/By Gameweek/GW{w}/player_gameweek_stats.csv"
            x = pd.read_csv(f) if os.path.exists(f) else []
            if len(x): out.append(pd.DataFrame(dict(season=s, gw=w + 1, code=x.id.map(code), avail=availability(x))).join(takers(x)))
    return pd.concat(out).dropna().drop_duplicates(["season", "gw", "code"])

STATS = ["shots", "sot", "box", "chances", "pens", "actions"]
def match_stats(root, M):
    """Shots, touches in the box, chances created, penalties and defensive actions per player per league match, since 2024-25."""
    out = []
    for s, d in STAT_DIRS.items():
        r = root.replace(LIVE_DIR, d); old = s == "2024-25"
        files = lambda n: [f"{r}/{n}/{n}.csv"] if old else [f for f in (f"{r}/By Gameweek/GW{w}/{n}.csv" for w in range(1, 39)) if os.path.exists(f)]
        read = lambda n: pd.concat([x for x in (pd.read_csv(f, low_memory=False) for f in files(n)) if len(x)]).drop_duplicates(["match_id"] if n == "matches" else ["match_id", "player_id"])
        m = read("matches"); m = m if old else m[m.tournament == "prem"]; x = read("playermatchstats"); x = x[pd.to_numeric(x.minutes_played, errors="coerce") > 0].merge(m[["match_id", "home_team", "away_team"]], on="match_id")
        x["code"] = x.player_id.map(pd.read_csv(f"{r}/players/players.csv" if old else f"{r}/players.csv").set_index("player_id").player_code)
        n = lambda c: pd.to_numeric(x[c], errors="coerce").fillna(0) if c in x else 0.0     # the source leaves zeros blank this season
        x = x.assign(season=s, home=x.home_team.astype(int), away=x.away_team.astype(int), sh=n("total_shots"), sot=n("shots_on_target"), box=n("touches_opposition_box"), chances=n("chances_created"), pens=n("penalties_scored") + n("penalties_missed"),
            cbit=n("clearances") + n("blocks") + n("interceptions") + (n("tackles") if x.get("tackles", pd.Series(dtype=float)).notna().any() else n("tackles_won")), rec=n("recoveries"))
        out.append(x[["season", "home", "away", "code", "sh", "sot", "box", "chances", "pens", "cbit", "rec"]].rename(columns={"sh": "shots"}))
    return pd.concat(out).merge(M[["season", "home", "away", "match"]].astype({"home": int, "away": int}), on=["season", "home", "away"]).drop(columns=["season", "home", "away"])

def others(root):
    """Matches outside the league: Champions League, Europa League, Conference League, FA Cup, EFL Cup, the super cups and friendlies.
    One table of clubs per match, one of minutes per player. Matches without a date are listed too, because the weeks around them can't be trusted."""
    games, mins = [], []
    for s, d in OTHER_DIRS.items():
        r = root.replace(LIVE_DIR, d); code = pd.read_csv(f"{r}/players.csv").set_index("player_id").player_code
        for f in sorted(glob.glob(f"{glob.escape(r)}/By Tournament/*/*/matches.csv")):
            m = pd.read_csv(f, low_memory=False); p = f.replace("matches.csv", "playermatchstats.csv"); m["ko"] = pd.to_datetime(m.kickoff_time, utc=True, format="ISO8601", errors="coerce"); m["fin"] = m.finished.astype(str).str.lower().eq("true")
            games += [m[["match_id", "ko", "fin", "gameweek"]].assign(season=s, comp=f.split("/")[-3], team=m[c]) for c in ("home_team", "away_team")]
            if os.path.exists(p): x = pd.read_csv(p, low_memory=False); mins.append(pd.DataFrame(dict(match_id=x.match_id, code=x.player_id.map(code), minutes=pd.to_numeric(x.minutes_played, errors="coerce"))))
    G = pd.concat(games).dropna(subset=["team"]).drop_duplicates(["match_id", "team"]).astype({"team": int}); X = pd.concat(mins); X = X[X.code.notna() & (X.minutes > 0)].drop_duplicates(["match_id", "code"]).astype({"code": int})
    return dict(games=G.assign(known=G.fin & G.match_id.isin(X.match_id)).reset_index(drop=True), minutes=X.reset_index(drop=True))

def crowd(x):
    """Each player's share of all the transfers FPL managers have made for the next gameweek, in and out. Many know about injuries, rests and form before the numbers show it.
    Shares, because the count depends on how long before the deadline it is taken. Blank in the first hours after a deadline, when it is too small to mean anything."""
    i, o = (pd.to_numeric(x[c], errors="coerce").fillna(0) for c in ("transfers_in_event", "transfers_out_event")); a, b = i.sum(), o.sum(); ok = min(a, b) > 2e5
    return pd.DataFrame(dict(tin=np.log1p(1000 * i / a), tout=np.log1p(1000 * o / b), tnet=1000 * (i / a - o / b)) if ok else dict(tin=np.nan, tout=np.nan, tnet=np.nan), index=x.index)

def crowds(root):
    """The same for every past gameweek: the archive's weekly counts, and since 2025-26 the last count saved before the deadline. Nothing for gameweek 1, which has no transfers."""
    out = []
    for s in PAST:
        if s in OTHER_DIRS: continue
        d = f"{CACHE}/{s}"; r = pd.read_csv(f"{d}/players_raw.csv", low_memory=False); g = pd.read_csv(f"{d}/merged_gw.csv", low_memory=False).drop_duplicates(["GW", "element"]).rename(columns=dict(transfers_in="transfers_in_event", transfers_out="transfers_out_event"))
        out += [pd.DataFrame(dict(season=s, gw=w, code=x.element.map(dict(zip(r.id, r.code))))).join(crowd(x)) for w, x in g[g.GW > 1].groupby("GW")]
    for s, d in OTHER_DIRS.items():
        r = root.replace(LIVE_DIR, d); pl = pd.read_csv(f"{r}/players.csv"); code = dict(zip(pl.player_id, pl.player_code))
        for w in range(1, 38):
            f = f"{r}/By Gameweek/GW{w}/player_gameweek_stats.csv"; x = pd.read_csv(f) if os.path.exists(f) else []
            if len(x): out.append(pd.DataFrame(dict(season=s, gw=w + 1, code=x.id.map(code))).join(crowd(x)))
    return pd.concat(out).dropna().drop_duplicates(["season", "gw", "code"])

def load(fresh_live=False):
    root = download(fresh_live)
    P, M, T = map(list, zip(*[past_season(s) for s in PAST]))
    g, m, t, snaps, pl, done = live_season(root)
    P = pd.concat(P + [g], ignore_index=True); M = pd.concat(M + [m], ignore_index=True); T = pd.concat(T + [t], ignore_index=True)
    order = {s: i for i, s in enumerate(PAST + [LIVE])}
    for d in (P, M):
        d["t"] = d.season.map(order) * 100 + d.gw        # sortable gameweek clock
        d["kickoff"] = pd.to_datetime(d.kickoff, utc=True, format="ISO8601")
    P = P[P.code.notna()].copy(); P["code"] = P.code.astype(int)
    # xG only started part-way through 2022-23: blank it (not zero) before then
    has = P.groupby("match").expected_goals.transform("sum") > 0
    P.loc[~has, ["expected_goals", "expected_assists", "expected_goals_conceded"]] = np.nan
    xg = P[has].groupby(["match", "home"]).expected_goals.sum().unstack()
    M["hxg"] = M.match.map(xg[1]); M["axg"] = M.match.map(xg[0])
    fin = M.finished.astype(str).str.lower().eq("true"); M["finished"] = fin & M.hg.notna()
    P = P.merge(flags(root), on=["season", "gw", "code"], how="left").merge(crowds(root), on=["season", "gw", "code"], how="left")
    P = P.merge(match_stats(root, M), on=["match", "code"], how="left"); known = P.season.isin(list(STAT_DIRS))
    P["actions"] = P.cbit + P.rec * (P.pos != "DEF")                # what FPL counts: defenders get no credit for recoveries
    for c in STATS: P.loc[known & P[c].isna(), c] = 0.0
    first = (P.season == "2024-25") & (P.pos != "GKP"); P.loc[first, "defensive_contribution"] = P.actions[first]     # FPL only began counting in 2025-26, where this sum matches its own figure
    return dict(players=P.drop(columns=["cbit", "rec"]).sort_values(["t", "kickoff"]).reset_index(drop=True), matches=M.sort_values("kickoff").reset_index(drop=True),
                teams=T, snaps=snaps, live_players=pl, done=done, root=root, other=others(root), next_gw=max(done) + 1)

if __name__ == "__main__":
    D = load(); P, M = D["players"], D["matches"]
    print(P.groupby("season").agg(rows=("code","size"), players=("code","nunique"), gws=("gw","nunique"), pts=("total_points","sum"), mins=("minutes","sum"), xg=("expected_goals","sum"), dc=("defensive_contribution","sum")))
    print(M[M.finished].groupby("season").agg(n=("match","size"), hg=("hg","mean"), ag=("ag","mean"), hxg=("hxg","mean"), axg=("axg","mean")))
    print("next GW", D["next_gw"]); print(P[["value","own","fpl_xp"]].isna().groupby(P.season).mean())
