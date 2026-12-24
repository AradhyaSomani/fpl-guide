"""Goals model: expected goals for and against in every match.

Time-decayed ridge Poisson regression on attack + defence + home advantage. The target blends xG
with actual goals because xG is the steadier signal. Newly promoted sides get their own shared
starting level, learned from previous promoted sides, until they have enough matches of their own.
"""
import itertools
import numpy as np, pandas as pd
from scipy.sparse import csr_matrix
from scipy.stats import poisson
from sklearn.linear_model import PoissonRegressor

BEST = dict(half_life=20, alpha=0.012, xg_weight=0.75)     # tuned on 2023-24 and 2024-25; half-life in gameweeks

def _promoted(M):
    out, prev = {}, None
    for s in sorted(M.season.unique()):
        cur = set(M[M.season == s].home); out[s] = cur - prev if prev else set(); prev = cur
    return out

class GoalsModel:
    def __init__(self, half_life=None, alpha=None, xg_weight=None):
        b = BEST; self.hl = half_life or b["half_life"]; self.alpha = alpha or b["alpha"]; self.w = b["xg_weight"] if xg_weight is None else xg_weight
    def _clock(self, season, gw): return self.sidx[season] * 38 + gw
    def _X(self, att, dfn, home, season):
        n = len(att); k = len(self.teams); r, c, v = [], [], []
        for i, (a, d, h, s) in enumerate(zip(att, dfn, home, season)):
            if a in self.ti: r.append(i); c.append(self.ti[a]); v.append(1)
            if d in self.ti: r.append(i); c.append(k + self.ti[d]); v.append(1)
            r += [i]; c += [2*k]; v += [h]
            p = self.prom.get(s, set())
            if a in p: r.append(i); c.append(2*k+1); v.append(1)
            if d in p: r.append(i); c.append(2*k+2); v.append(1)
        return csr_matrix((v, (r, c)), shape=(n, 2*k+3), dtype=float)
    def fit(self, M, season, gw):
        """Uses only matches from gameweeks before (season, gw)."""
        self.sidx = {s: i for i, s in enumerate(sorted(M.season.unique()))}; self.prom = _promoted(M)
        now = self._clock(season, gw); clk = M.season.map(self.sidx) * 38 + M.gw
        T = M[M.finished & (clk < now)]; age = (now - clk[T.index]).to_numpy()
        self.teams = sorted(set(T.home) | set(T.away)); self.ti = {t: i for i, t in enumerate(self.teams)}
        def tgt(g, x): return np.where(x.isna(), g, self.w * x.fillna(0) + (1 - self.w) * g)
        y = np.r_[tgt(T.hg, T.hxg), tgt(T.ag, T.axg)]
        X = self._X(np.r_[T.home, T.away], np.r_[T.away, T.home], np.r_[np.ones(len(T)), np.zeros(len(T))], np.r_[T.season, T.season])
        w = np.tile(0.5 ** (age / self.hl), 2)
        self.m = PoissonRegressor(alpha=self.alpha, max_iter=500).fit(X, y, sample_weight=w)
        self.scale = np.average(np.r_[T.hg, T.ag], weights=w) / np.average(y, weights=w)   # xG level -> goals level
        self.avg = (np.average(T.hg, weights=w[:len(T)]), np.average(T.ag, weights=w[:len(T)]))
        return self
    def predict(self, F):
        n = len(F); f = lambda a, d, h: self.m.predict(self._X(a, d, np.full(n, h), F.season)) * self.scale
        return f(F.home, F.away, 1.0), f(F.away, F.home, 0.0)
    def ratings(self, season):
        k = len(self.teams); c = self.m.coef_; p = self.prom.get(season, set()); base = np.exp(self.m.intercept_ + c[2*k] / 2) * self.scale
        return pd.DataFrame([dict(team=t, attack=base * np.exp(c[i] + (c[2*k+1] if t in p else 0)), defence=base * np.exp(c[k+i] + (c[2*k+2] if t in p else 0))) for t, i in self.ti.items()])

def walk(M, seasons, **kw):
    out = []
    for s in seasons:
        for gw in sorted(M[(M.season == s) & M.finished].gw.unique()):
            m = GoalsModel(**kw).fit(M, s, gw); F = M[(M.season == s) & (M.gw == gw) & M.finished].copy()
            F["ph"], F["pa"] = m.predict(F); F["bh"], F["ba"] = m.avg; out.append(F)
    return pd.concat(out)

def score(W):
    y = np.r_[W.hg, W.ag]; p = np.r_[W.ph, W.pa]; b = np.r_[W.bh, W.ba]; cs = (y == 0)
    ll = lambda q: -poisson.logpmf(y, q).mean(); br = lambda q: ((np.exp(-q) - cs) ** 2).mean()
    return dict(n=len(W), logloss=ll(p), base_logloss=ll(b), mae=abs(y-p).mean(), base_mae=abs(y-b).mean(), cs_brier=br(p), base_cs_brier=br(b), bias=p.mean()-y.mean())

def tune(M):
    res = []
    for hl, a, w in itertools.product([25, 40, 60], [0.002, 0.005, 0.012], [0.5, 0.75, 1.0]):
        res.append(dict(half_life=hl, alpha=a, xg_weight=w, **score(walk(M, ["2023-24", "2024-25"], half_life=hl, alpha=a, xg_weight=w))))
    return pd.DataFrame(res).sort_values("logloss")

if __name__ == "__main__":
    import data; M = data.load()["matches"]
    r = tune(M); print(r.head(6).round(4).to_string()); print(r.tail(2).round(4).to_string())
    b = r.iloc[0]; kw = dict(half_life=b.half_life, alpha=b.alpha, xg_weight=b.xg_weight); print("chosen", kw)
    for s in ["2025-26", "2026-27"]: print(s, {k: round(v, 4) for k, v in score(walk(M, [s], **kw)).items()})
