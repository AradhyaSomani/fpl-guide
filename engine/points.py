"""Points model: expected FPL points per player per match, built up from its parts.

  xPts = P(play) x [appearance + goals + assists + clean sheet - goals conceded + saves + bonus - cards] + defensive contributions
then averaged with a model trained directly on points. Every feature uses earlier gameweeks only.
"""
import warnings
import numpy as np, pandas as pd, lightgbm as lgb
from scipy.special import expit, logit
from scipy.stats import poisson
from sklearn.linear_model import PoissonRegressor
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from goals import GoalsModel
warnings.filterwarnings("ignore")

GOAL = {"GKP": 10, "DEF": 6, "MID": 5, "FWD": 4}; CS = {"GKP": 4, "DEF": 4, "MID": 1, "FWD": 0}
DC_LINE = {"GKP": 999, "DEF": 10, "MID": 12, "FWD": 12}     # 2 points for reaching this many defensive actions
ROLL = ["minutes","starts","expected_goals","expected_assists","goals_scored","assists","bonus","bps","saves","defensive_contribution","threat","creativity","influence","pts_x","yellow_cards"]
PER90 = ["expected_goals","expected_assists","bps","saves","defensive_contribution","threat","creativity","pts_x","bonus"]
# Extra counts, known since 2024-25. Tested part by part: each is used only where it made that prediction better on past gameweeks.
MORE = ["shots","sot","box","pens","npxg","chances"]
SHOTS = [f"{c}_{k}" for c in ("shots","sot","box","pens","npxg") for k in ("e3","e12","p90")] + ["pen", "np_fx"]
CREATE = [f"{c}_{k}" for c in ("chances","box") for k in ("e3","e12","p90")] + ["corner", "xa_fx", "ch_fx"]
SQUAD = ["out_pos","out_team","depth_av","rival","av_l1","av_l3","peak"]      # who else is out, and whether this player is just back
KEEPER = ["xga","xgf","home","saves_p90","op_sot","tm_sot_a","tm_saves","op_saves_a"]

def add_targets(P):
    P = P.copy()
    P["dc_hit"] = np.where(P.defensive_contribution.isna(), np.nan, (P.defensive_contribution >= P.pos.map(DC_LINE)).astype(float))
    P["pts_x"] = P.total_points - 2 * P.dc_hit.where(P.season >= "2025-26", 0).fillna(0)     # points without defensive contributions, which FPL has only given since 2025-26
    P["npxg"] = (P.expected_goals - .79 * P.pens).clip(lower=0)      # xG without penalties
    return P

def add_team(P, M):
    """Expected goals for/against from a goals model refitted before every gameweek."""
    out = []
    for (s, gw), F in M.groupby(["season", "gw"]):
        if (M.finished & ((M.season < s) | ((M.season == s) & (M.gw < gw)))).sum() < 30: continue
        F = F.copy(); F["ph"], F["pa"] = GoalsModel().fit(M, s, gw).predict(F); out.append(F[["match", "ph", "pa"]])
    return join_team(P, pd.concat(out).set_index("match"))

def join_team(P, L):
    P = P.copy(); h, a = P.match.map(L.ph), P.match.map(L.pa)
    P["xgf"] = np.where(P.home == 1, h, a); P["xga"] = np.where(P.home == 1, a, h); return P

def history(P):
    """Form features as they stood before each gameweek (rows of one double gameweek share the same values)."""
    P = P.sort_values(["code", "t", "kickoff"]).reset_index(drop=True); g = P.groupby("code", sort=False); F = {}
    for c in ROLL + MORE:
        sh = g[c].shift(1); k = P.code
        for hl in (3, 12): F[f"{c}_e{hl}"] = sh.groupby(k).transform(lambda x: x.ewm(halflife=hl, ignore_na=True).mean())
    prior = P.groupby("pos")
    for c in PER90 + MORE:       # per-90 rates, pulled towards the position average until there are enough minutes
        m90 = P.minutes.where(P[c].notna()) / 90
        a = (P[c].where(m90.notna())).groupby(P.code).shift(1).groupby(P.code).transform(lambda x: x.ewm(halflife=20, ignore_na=True).mean())
        b = m90.groupby(P.code).shift(1).groupby(P.code).transform(lambda x: x.ewm(halflife=20, ignore_na=True).mean())
        n = m90.fillna(0).groupby(P.code).cumsum() - m90.fillna(0); w = (n / (n + 5))
        mu = P.pos.map((prior[c].sum() / prior.minutes.sum() * 90)) if c not in ("defensive_contribution", *MORE) else P.pos.map(P[P[c].notna()].groupby("pos").apply(lambda d: d[c].sum() / d.minutes.sum() * 90))
        F[f"{c}_p90"] = w * (a / b.clip(lower=.05)).clip(upper=mu * 12) .fillna(mu) + (1 - w) * mu
    F["n90"] = (P.minutes.fillna(0) / 90).groupby(P.code).cumsum() - P.minutes.fillna(0) / 90
    for i in (1, 2, 3): F[f"min_l{i}"] = g.minutes.shift(i)
    F["starts_l5"] = g.starts.shift(1).groupby(P.code).transform(lambda x: x.rolling(5, min_periods=1).mean())
    F["same_season"] = (g.season.shift(1) == P.season).astype(float); F["same_team"] = (g.team.shift(1) == P.team).astype(float)
    F["rest"] = (P.kickoff - g.kickoff.shift(1)).dt.total_seconds().div(86400).clip(upper=30)
    av = g.avail; F["av_l1"] = av.shift(1); F["av_l3"] = av.shift(1).groupby(P.code).transform(lambda x: x.rolling(3, min_periods=1).mean())
    F["peak"] = F["minutes_e3"].groupby(P.code).transform(lambda x: x.rolling(6, min_periods=1).max())      # usual minutes before any absence
    X = pd.DataFrame(F, index=P.index)
    first = P.groupby(["code", "t"]).cumcount() > 0
    X[first] = np.nan; keys = [P.code, P.t]; X = X.groupby(keys).transform("first")
    own = [c for c in X.columns if c not in SQUAD and not any(c.startswith(m + "_") for m in MORE)]
    return pd.concat([P, X], axis=1), own

def tables(P):
    """How often each position has been earning defensive points lately, and what each side's matches have been like for shots on target and saves."""
    d = P[(P.minutes > 0) & P.dc_hit.notna() & (P.pos != "GKP")].groupby(["pos", "t"]).dc_hit.agg(["sum", "size"]).sort_index()
    e = d.groupby(level=0).transform(lambda x: x.ewm(halflife=8).mean()); level = (e["sum"] / e["size"]).rename("dc_level").reset_index().sort_values("t")
    y = P[(P.minutes > 0) & P.sot.notna()].groupby(["match", "team", "opp", "kickoff"])[["sot", "saves"]].sum().reset_index()
    y = y.merge(y[["match", "team", "sot", "saves"]], left_on=["match", "opp"], right_on=["match", "team"], suffixes=("", "_a")).sort_values("kickoff"); c = ["sot", "saves", "sot_a", "saves_a"]
    style = pd.concat([y[["team", "kickoff"]], y.groupby("team")[c].transform(lambda x: x.ewm(halflife=8, min_periods=3).mean())], axis=1)
    return level, style, y[c].mean()

def add_tables(P, L):
    """Attach the tables as they stood before each match."""
    level, style, mean = L; P = P.reset_index(drop=True); P["_i"] = P.index; P = P.sort_values(["t", "_i"])
    P = pd.merge_asof(P, level.astype({"t": P.t.dtype}), on="t", by="pos", allow_exact_matches=False).sort_values(["kickoff", "_i"])
    for k in ("team", "opp"):
        s = style.rename(columns={"team": k, **{c: f"{'tm' if k == 'team' else 'op'}_{c}" for c in mean.index}}).astype({k: P[k].dtype, "kickoff": P.kickoff.dtype})
        P = pd.merge_asof(P, s, on="kickoff", by=k, allow_exact_matches=False)
    for k in ("tm", "op"):
        for c in mean.index: P[f"{k}_{c}"] = P[f"{k}_{c}"].fillna(mean[c])
    P["dc_level"] = P.dc_level.clip(.003, .5); P["dc_hit_base"] = P.dc_level; return P.sort_values("_i").drop(columns="_i").reset_index(drop=True)

def finish(P):
    P = P.copy()
    P["pos_i"] = P.pos.map({"GKP": 0, "DEF": 1, "MID": 2, "FWD": 3}); P["val_x"] = P.value - P.pos.map({"GKP": 4., "DEF": 4., "MID": 4.5, "FWD": 4.5})
    P["cs_p"] = np.exp(-P.xga); P["lown"] = np.log1p(P.own); P["is25"] = P.avail.fillna(1)
    P["xg_fx"] = P.expected_goals_p90 * P.xgf / 1.45; P["xa_fx"] = P.expected_assists_p90 * P.xgf / 1.45
    P["np_fx"] = P.npxg_p90 * P.xgf / 1.45; P["ch_fx"] = P.chances_p90 * P.xgf / 1.45
    # team-mates who are out leave minutes for the others
    here, usual = [P.match, P.team], P.peak * (1 - P.is25); P["lost"], P["eff"] = usual, P.minutes_e3 * P.is25
    P["out_pos"] = P.groupby(here + [P.pos]).lost.transform("sum") - P.lost; P["out_team"] = P.groupby(here).lost.transform("sum") - P.lost
    P["depth_av"] = P.groupby(here + [P.pos]).eff.rank(ascending=False, method="first"); P["rival"] = P.groupby(here + [P.pos]).eff.transform("sum") - P.eff
    # who else plays this position for the club: rank by recent minutes
    P["depth"] = P.groupby(["match", "team", "pos"]).minutes_e3.rank(ascending=False, method="first")
    P["r_val"] = P.groupby(["match", "team", "pos"]).value.rank(ascending=False, method="first")
    return P
FX = ["pos_i","home","xgf","xga","cs_p","value","val_x","lown","gw","depth","r_val"]

THREADS = 2
def booster(obj, n, **k): return dict(objective=obj, n_estimators=n, learning_rate=.03, num_leaves=k.pop("leaves", 15), min_child_samples=80, subsample=.8, subsample_freq=1, colsample_bytree=.6, reg_lambda=5, verbose=-1, num_threads=THREADS, seed=7, **k)

class PointsModel:
    def __init__(self, feats): self.f = feats + FX
    def fit(self, D):
        D = D[D.minutes.notna() & D.xgf.notna()]; Y = D[D.minutes > 0]; f = self.f; m = self.m = {}
        w = lambda d: .75 ** ((d.t.max() // 100) - d.t // 100)
        A = D[~(D.avail < 1) & (D.t >= 100)]      # flagged players are handled by the flag itself, so they don't teach the model about team selection
        m["play"] = lgb.LGBMClassifier(**booster("binary", 350)).fit(A[f + SQUAD], A.minutes > 0, sample_weight=w(A))
        m["p60"] = lgb.LGBMClassifier(**booster("binary", 350)).fit(A[f + SQUAD], A.minutes >= 60, sample_weight=w(A))
        m["mins"] = lgb.LGBMRegressor(**booster("l2", 300)).fit(Y[f], Y.minutes, sample_weight=w(Y))
        X = Y[Y.expected_goals.notna()]; O = X[X.pos != "GKP"]
        m["xg"] = lgb.LGBMRegressor(**booster("tweedie", 300, leaves=10, tweedie_variance_power=1.3)).fit(O[f + ["xg_fx"] + SHOTS], O.expected_goals, sample_weight=w(O))
        m["xa"] = lgb.LGBMRegressor(**booster("tweedie", 300, leaves=10, tweedie_variance_power=1.3)).fit(O[f + ["xa_fx"]], O.expected_assists, sample_weight=w(O))
        self.gr = O.goals_scored.sum() / O.expected_goals.sum(); self.ar = O.assists.sum() / O.expected_assists.sum()
        K = Y[Y.pos == "GKP"]; self.ksv = K.saves.sum() / (K.xga * K.minutes / 90).sum(); self.kfloor = (K.saves // 3).sum() / K.saves.sum()
        K = K[K.t >= 100]; m["sv"] = make_pipeline(StandardScaler(), PoissonRegressor(alpha=.05, max_iter=300)).fit(K[KEEPER], K.saves, poissonregressor__sample_weight=w(K))     # few keepers, so a simple formula beats trees here
        C = O[O.chances.notna()]; m["ch"] = lgb.LGBMRegressor(**booster("poisson", 250, leaves=10)).fit(C[f + CREATE], C.chances, sample_weight=w(C)) if len(C) > 1500 else None
        m["bonus"] = lgb.LGBMRegressor(**booster("tweedie", 200, leaves=10, tweedie_variance_power=1.3)).fit(Y[f], Y.bonus, sample_weight=w(Y))
        m["card"] = lgb.LGBMRegressor(**booster("l2", 120, leaves=8)).fit(Y[f], (Y.yellow_cards + 3 * Y.red_cards + 2 * Y.own_goals + 2 * Y.penalties_missed), sample_weight=w(Y))
        # defensive points: learn how far each player sits from his position's current hit rate, so the model follows the season
        d = Y[Y.dc_hit.notna() & Y.dc_level.notna() & (Y.pos != "GKP")]; self.has_dc = len(d) > 1500
        if self.has_dc: m["dc"] = lgb.LGBMClassifier(**booster("binary", 200, leaves=8)).fit(d[f], d.dc_hit, sample_weight=w(d), init_score=logit(d.dc_level))
        m["direct"] = lgb.LGBMRegressor(**booster("l2", 250, leaves=10)).fit(Y[f + ["xg_fx", "xa_fx"]], Y.pts_x, sample_weight=w(Y))
        self.cs_fix = Y[(Y.minutes >= 60)].clean_sheets.mean() / Y[(Y.minutes >= 60)].cs_p.mean()
        return self
    def predict(self, D):
        f, m = self.f, self.m; R = D[["season","gw","t","match","code","name","pos","team","opp","home","value","own","xgf","xga"]].copy(); gk = (D.pos == "GKP").to_numpy()
        av = D.avail.fillna(1).to_numpy()
        play = m["play"].predict_proba(D[f + SQUAD])[:, 1]; p60 = np.minimum(m["p60"].predict_proba(D[f + SQUAD])[:, 1], play)
        R["p_play"], R["p60"] = play * av, p60 * av; R["xmins"] = R.p_play * m["mins"].predict(D[f]).clip(1, 90); q = (R.p60 / R.p_play.clip(1e-6)).to_numpy()
        z = lambda a: np.where(gk, 0, a)
        xg = z(m["xg"].predict(D[f + ["xg_fx"] + SHOTS])); raw = pd.Series(xg * play * av, index=D.index)
        # a side's players should add up to what the goals model expects of the side (3% are own goals)
        side = raw.groupby([D.match, D.team]).transform("sum"); k = (D.xgf * .97 / side.clip(lower=.05)).clip(.7, 1.4).to_numpy(); xg0 = xg; xg = xg * k; xa = z(m["xa"].predict(D[f + ["xa_fx"]]))
        lam = D.xga.to_numpy(); cs = np.minimum(np.exp(-lam) * self.cs_fix, .8) * q
        gc = sum(poisson.sf(2 * k - 1, lam * (.35 + .6 * q)) for k in (1, 2, 3)) * D.pos.isin(["GKP", "DEF"]).to_numpy()
        sv = np.where(gk, m["sv"].predict(D[KEEPER]), 0); bon = m["bonus"].predict(D[f]).clip(0, 3); card = m["card"].predict(D[f]).clip(0)
        dc = np.where(gk, 0, expit(m["dc"].predict(D[f], raw_score=True) + logit(D.dc_level.fillna(.1)))) if self.has_dc else np.zeros(len(D)); ch = z(m["ch"].predict(D[f + CREATE])) if m["ch"] else np.zeros(len(D))
        pp = R.p_play.to_numpy(); R["xg"], R["xa"], R["cs"], R["saves"], R["xbonus"], R["p_dc"], R["chances"] = pp*xg, pp*xa, pp*cs, pp*sv, pp*bon, pp*dc, pp*ch
        built = 1 + q + xg * self.gr * D.pos.map(GOAL).to_numpy() + xa * self.ar * 3 + cs * D.pos.map(CS).to_numpy() - gc + sv * self.kfloor + bon - card
        direct = m["direct"].predict(D[f + ["xg_fx", "xa_fx"]])
        direct = direct + (xg - xg0) * D.pos.map(GOAL).to_numpy()
        R["pts_built"] = pp * (built + 2 * dc); R["pts_direct"] = pp * (direct + 2 * dc); R["xpts"] = .5 * R.pts_built + .5 * R.pts_direct
        return R

def table(D):
    P = add_team(add_targets(D["players"]), D["matches"]); P, f = history(P); return finish(add_tables(P, tables(P))), f

def backtest(P, f, season, every=5):
    S = P[P.season == season]; out = []; gws = sorted(S.gw.unique())
    for i, gw in enumerate(gws):
        if i % every == 0: mod = PointsModel(f).fit(P[P.t < S[S.gw == gw].t.iloc[0]])
        T = S[S.gw == gw]; r = mod.predict(T)
        for c in ["total_points","minutes","fpl_xp","minutes_e3","min_l1","pts_x_e3","expected_goals","expected_assists","dc_hit","clean_sheets","bonus","avail","goals_scored","assists","expected_goals_p90","expected_assists_p90","chances_p90","saves_p90","bonus_p90","minutes_e12","dc_hit_base"]: r[c] = T[c]
        r["y_saves"], r["y_chances"], r["y_conceded"] = T.saves, T.chances, T.goals_conceded
        out.append(r)
    return pd.concat(out)
