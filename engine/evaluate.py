"""Honest accuracy test: for every gameweek, predict using only what was known before its deadline."""
import json, multiprocessing as mp, os
import numpy as np, pandas as pd
import data, points
from scipy.stats import spearmanr

# FPL's own pre-match forecast is only usable for 2026-27. The 2025-26 archive is blank in 27 of 37 weeks and
# in the rest it was saved after the matches (0.63 correlation with results), so it is not a fair benchmark.
FPL_OK = {"2026-27"}

def report(B):
    ks = ["xpts", "built", "direct", "form"] + (["fpl"] if B.season.iloc[0] in FPL_OK else [])
    g = B.groupby(["gw", "code"]).agg(xpts=("xpts","sum"), built=("pts_built","sum"), direct=("pts_direct","sum"), y=("total_points","sum"), fpl=("fpl_xp","sum"), form=("pts_x_e3","mean"), reg=("minutes_e3","mean"), mins=("minutes","sum"), pos=("pos","first"), nan=("fpl_xp", lambda x: x.isna().any())).reset_index()
    g = g[(g.gw > 1) & (~g.nan if "fpl" in ks else True)]; out = {}
    for name, d in (("regular starters", g[g.reg >= 60]), ("everyone", g)):
        base = d.y.mean(); o = {}
        for k in ks:
            p = d[k].fillna(0); o[k] = dict(mae=round(float((d.y-p).abs().mean()),3), rmse=round(float(((d.y-p)**2).mean()**.5),3), corr=round(float(np.corrcoef(d.y,p)[0,1]),3), rank=round(float(np.mean([spearmanr(x.y,x[k].fillna(0))[0] for _,x in d.groupby("gw")])),3), bias=round(float(p.mean()-base),3))
        out[name] = dict(n=len(d), **o)
    top = {k: round(float(np.mean([x.nlargest(15, k).y.mean() for _, x in g.groupby("gw")])), 2) for k in ks}
    cap = {k: round(float(np.mean([x.nlargest(1, k).y.mean() for _, x in g.groupby("gw")])), 2) for k in ks}
    out["average points of top-15 picks"] = top; out["average points of top pick"] = cap; return out

def parts(B):
    """Each prediction on its own, for players who played: how much of the ordinary guess's error it removes (squared error; 0% = no better)."""
    B = B[(B.gw > 1) & (B.minutes > 0)]; q = 1 / B.p_play.clip(lower=.02); out = B[B.pos != "GKP"]; gk = B[B.pos == "GKP"]; side = gk[gk.minutes >= 90]; full = B[(B.minutes >= 60) & B.pos.isin(["GKP", "DEF", "MID"])]; dc = out[out.dc_hit.notna() & (out.p_dc > 0)]; m = lambda d: d.minutes_e12.fillna(0) / 90
    J = [("Goals (xG)", out, out.xg * q, out.expected_goals_p90 * m(out), out.expected_goals), ("Assists (xA)", out, out.xa * q, out.expected_assists_p90 * m(out), out.expected_assists), ("Chances created", out, out.chances * q, out.chances_p90 * m(out), out.y_chances),
         ("Goals conceded", side, side.xga, None, side.y_conceded), ("Clean sheets", full, full.cs / full.p60.clip(lower=.02), None, full.clean_sheets), ("Defensive points (defcon)", dc, dc.p_dc * q, dc.dc_hit_base, dc.dc_hit), ("Saves", gk, gk.saves * q, gk.saves_p90 * m(gk), gk.y_saves), ("Bonus", B, B.xbonus * q, B.bonus_p90 * m(B), B.bonus)]
    r = []
    for name, d, p, base, y in J:
        ok = y.notna(); y = y[ok].astype(float); p = p.reindex(y.index).astype(float); b = pd.Series(y.mean(), y.index) if base is None else base.reindex(y.index).fillna(0).astype(float)
        e = lambda x: float(((x - y) ** 2).mean()); r.append(dict(name=name, n=len(y), predicted=round(float(p.mean()), 3), actual=round(float(y.mean()), 3), gain=round(100 * (1 - e(p) / e(b)), 1), corr=round(float(np.corrcoef(p, y)[0, 1]), 3)))
    return r

def one(s): return s, points.backtest(P, f, s)

def through(D):
    """The last gameweek of this season with every match finished."""
    M = D["matches"]; M = M[M.season == data.LIVE]; return int(max((g for g in D["done"] if M[M.gw == g].finished.all()), default=0))

if __name__ == "__main__":
    site = "../site/data.json"; J = json.load(open(site)); old = J.get("accuracy") or {}; D = data.load(); last = through(D)
    if last < 2 or (old.get("through", 0) >= last and os.environ.get("RETEST") != "1"):
        print(f"Accuracy test: nothing new since gameweek {old.get('through', 0)}."); raise SystemExit
    P, f = points.table(D); P = P[(P.season != data.LIVE) | (P.gw <= last)]; res = {"through": last}
    with mp.get_context("fork").Pool(2) as pool: runs = dict(pool.map(one, ["2025-26", "2026-27"], chunksize=1))
    for s, B in runs.items():
        B = B.reset_index(drop=True); B.to_pickle(f"/tmp/bt_{s}.pkl"); res[s] = report(B); res[s]["parts"] = parts(B); print(s); print(json.dumps(res[s], indent=1)); x = B[B.gw > 1]
        print("playing: predicted", round(x.p_play.mean(), 3), "actual", round((x.minutes > 0).mean(), 3), "right call", round(((x.p_play > .5) == (x.minutes > 0)).mean(), 3))
        n = [a[s]["regular starters"]["n"] if s in a else 0 for a in (res, old)]
        if n[0] < .9 * n[1]: raise SystemExit(f"Accuracy not saved, the data looks incomplete: {n[0]} regular starters in {s}, {n[1]} last time.")
    json.dump(res, open("../site/accuracy.json", "w"), separators=(",", ":"))
    J["accuracy"] = res; json.dump(J, open(site, "w"), ensure_ascii=False, separators=(",", ":"))
