"""Exact squad picker (integer programme): best legal squad, XI and captain for the money."""
import pulp

NEED = {"GKP": 2, "DEF": 5, "MID": 5, "FWD": 3}; LO = {"GKP": 1, "DEF": 3, "MID": 2, "FWD": 1}; HI = {"GKP": 1, "DEF": 5, "MID": 5, "FWD": 3}

def best_squad(pl, gws, budget=100.0, bench=.1, decay=.95, must=()):
    """pl: list of dicts with id, pos, team, price, x (list of expected points per gameweek). must: ids that have to start."""
    keep = set(must) | {p["id"] for q in NEED for p in sorted((p for p in pl if p["pos"] == q), key=lambda p: -sum(p["x"][g] for g in gws))[:60]}
    keep |= {p["id"] for q in NEED for p in sorted((p for p in pl if p["pos"] == q and any(p["x"][g] > 0 for g in gws)), key=lambda p: p["price"])[:15]}
    P = [p for p in pl if p["id"] in keep]; I = range(len(P)); m = pulp.LpProblem("squad", pulp.LpMaximize); B = lambda n, k: pulp.LpVariable.dicts(n, k, cat="Binary")
    s = B("s", I); k = [(i, g) for i in I for g in gws]; x = B("x", k); c = B("c", k); w = {g: decay ** j for j, g in enumerate(gws)}
    m += pulp.lpSum(w[g] * P[i]["x"][g] * (x[i, g] * (1 - bench) + c[i, g] + bench * s[i]) for i, g in k)
    m += pulp.lpSum(P[i]["price"] * s[i] for i in I) <= budget + 1e-6
    for q, n in NEED.items(): m += pulp.lpSum(s[i] for i in I if P[i]["pos"] == q) == n
    for t in {p["team"] for p in P}: m += pulp.lpSum(s[i] for i in I if P[i]["team"] == t) <= 3
    for i in I:
        if P[i]["id"] in must: m += pulp.lpSum(x[i, g] for g in gws) == len(gws)
    for g in gws:
        m += pulp.lpSum(x[i, g] for i in I) == 11; m += pulp.lpSum(c[i, g] for i in I) == 1
        for q in NEED: n = pulp.lpSum(x[i, g] for i in I if P[i]["pos"] == q); m += n >= LO[q]; m += n <= HI[q]
        for i in I: m += x[i, g] <= s[i]; m += c[i, g] <= x[i, g]
    m.solve(pulp.PULP_CBC_CMD(msg=0, timeLimit=60, gapRel=.0005))
    if pulp.LpStatus[m.status] != "Optimal": raise RuntimeError("no legal squad found")
    on = lambda v: v.value() > .5; g = gws[0]; squad = [i for i in I if on(s[i])]
    return dict(squad=[P[i]["id"] for i in squad], xi=[P[i]["id"] for i in squad if on(x[i, g])], captain=next(P[i]["id"] for i in squad if on(c[i, g])),
                cost=round(sum(P[i]["price"] for i in squad), 1), xpts=round(sum(P[i]["x"][g] * (on(x[i, g]) + on(c[i, g])) for i in squad), 1))
