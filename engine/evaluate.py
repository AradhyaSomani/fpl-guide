"""Honest accuracy test: for every gameweek, predict using only what was known before its deadline."""
import json, sys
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

if __name__ == "__main__":
    D = data.load(); P, f = points.table(D); res = {}
    P.to_pickle("/tmp/table.pkl")
    for s in ("2025-26", "2026-27"):
        B = points.backtest(P, f, s); B.to_pickle(f"/tmp/bt_{s}.pkl"); res[s] = report(B); print(s); print(json.dumps(res[s], indent=1))
        pl = B[B.minutes > 0]
        print("components (predicted vs actual sum):", {k: (round(B[a].sum()), round(B[b].sum())) for k, a, b in (("xg","xg","expected_goals"),("xa","xa","expected_assists"),("bonus","xbonus","bonus"),("dc","p_dc","dc_hit"),("cs","cs","clean_sheets"))}, "p_play", round(B.p_play.mean(),3), round((B.minutes>0).mean(),3))
    json.dump(res, open("/tmp/accuracy.json", "w"))
