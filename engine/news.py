"""Daily Premier League news: headlines + links from public RSS feeds, and what changed in FPL's own injury flags.

Stores headlines and links only, never article text. Feeds that can't be reached are reported, not hidden.
  python3 news.py --data ../site/data.json --prev /path/to/yesterday/data.json --out ../site/news.json [--add extra.json]
"""
import argparse, datetime as dt, email.utils, html, json, os, re, unicodedata, urllib.request
import xml.etree.ElementTree as ET

FEEDS = [("BBC Sport", "https://feeds.bbci.co.uk/sport/football/premier-league/rss.xml"),
         ("Sky Sports", "https://www.skysports.com/rss/11661")]
KINDS = [("injury", r"injur|ruled out|sidelined|hamstring|knee|ankle|fitness|surgery|suspen|\bban(ned)?\b|team news|return from|doubt|recover(y|s)|setback|set to miss|expected\s+(back|to return)|could \w+ return|minimise risk|fit again"),
         ("transfer", r"transfer|sign(s|ed|ing)?\b|\bbid\b|\bloan\b|\bfee\b|\bdeal\b|contract|\bmove to\b|target|medical|joins?\b|linked|window|interest in|\bjanuary\b")]
# Training news. A headline is read one part at a time, because one part can be about another player.
MISSED = r"(\bnot|n't|\byet to|\bunable to)( \w+){0,2} train(ed|ing)?\b|\bmiss(es|ed|ing)?( [\w']+){0,3} training|\b(out of|absent from|sat out|sits out)( [\w']+){0,3} training|\btrain(s|ed|ing)? (alone|individually|separately)"
BACK = r"\bback (in|at|to)( \w+){0,2} training|\b(has|have|had) (\w+ )?trained\b|\btrain(s|ed) (fully|again|normally|with the)|\b(returned|returns|resumed|resumes)( \w+){0,3} training|\btraining again\b"
NOT_YET = r"\bto (resume|return|be back|start)|\bexpect|\bhope|\bnext week|\bclose to|\bnear(s|ing)?\b|\bcould\b|\bmay\b|\bshould\b|\bif\b"      # a plan, not something that has happened
PLAYED = r"\b(came on|came off|off the bench|started|starts|scored|scores|played)\b"      # about a match that is already over
TRAIN_DAYS = 4
SKIP = r"\bquiz\b|tell us your|\bpodcast\b|how to watch"
KEEP_DAYS = 10

def plain(s): return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c)).lower().translate(str.maketrans({"ø": "o", "æ": "ae", "ł": "l", "đ": "d", "ı": "i", "ß": "ss", "ð": "d"}))
def training(t): return "missed" if re.search(MISSED, t) and not re.search(PLAYED, t) else "back" if re.search(BACK, t) and not re.search(NOT_YET, t) else None
def kind(t): return next((k for k, r in KINDS if re.search(r, t, re.I)), "news")

def feeds():
    items, errors = [], []
    for src, url in FEEDS:
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (rss reader)"}), timeout=30) as r: root = ET.fromstring(r.read(3_000_000))
        except Exception as e: errors.append(f"{src}: {type(e).__name__}"); continue
        for i in root.iter("item"):
            title, link = html.unescape(i.findtext("title") or "").strip(), (i.findtext("link") or "").split("?")[0].strip()
            if not title or re.search(SKIP, title, re.I) or not link.startswith("https://"): continue
            try: when = email.utils.parsedate_to_datetime(i.findtext("pubDate")).astimezone(dt.timezone.utc)
            except Exception: continue
            items.append(dict(kind=kind(title + " " + (i.findtext("description") or "")[:200]), title=title, source=src, url=link, date=when.isoformat(timespec="minutes"), more=re.sub(r"<[^>]+>", " ", i.findtext("description") or "")[:400]))
    return items, errors

def flag_changes(new, old, now):
    before = {p["id"]: p for p in old["players"]} if old else {}; out = []
    for p in new["players"]:
        q = before.get(p["id"])
        if not old or not q or (q["st"], q["news"]) == (p["st"], p["news"]) or max(p["own"], q["own"]) < .3: continue
        t = f"{p['full']} ({p['team']}): " + (p["news"] or "available again")
        out.append(dict(kind="injury", title=t, source="FPL", url="https://fantasy.premierleague.com/statistics", date=now, players=[p["id"]]))
    for i in set(before) - {p["id"] for p in new["players"]}:
        if before[i]["own"] >= .3: out.append(dict(kind="transfer", title=f"{before[i]['full']} has left FPL's player list ({before[i]['team']})", source="FPL", url="https://fantasy.premierleague.com/statistics", date=now))
    return out

def has(n, t): return re.search(rf"(?<!\w){re.escape(n)}(?!\w)", t)

def clubs(teams):
    """The names each club goes by in headlines."""
    club = {t["short"]: [plain(t["name"]), plain(t["name"]).split()[0]] for t in teams}
    for t, extra in {"MUN": "man utd", "MCI": "man city", "TOT": "spurs", "NFO": "forest", "AVL": "villa", "CRY": "palace"}.items(): club.setdefault(t, []).append(extra)
    for t in ("MUN", "MCI"): club[t] = [n for n in club[t] if n not in ("man", "manchester")]
    return club

def tag(items, players, teams):
    """Link stories to players by full name, or by a surname only one player has. A surname doesn't count when the
    headline is about other clubs, because it's often someone else (a coach, say)."""
    last, club = {}, clubs(teams)
    for p in players: last.setdefault(plain(p["name"]), []).append(p)
    full = [(plain(p["full"]), p["id"]) for p in players]; sur = [(n, p[0]) for n, p in last.items() if len(p) == 1 and len(n) > 3]
    for it in items:
        if it["source"] == "FPL": continue
        t = plain(it["title"]); on = {c for c, ns in club.items() if any(has(n, t) for n in ns)}
        it["players"] = sorted({i for n, i in full if has(n, t)} | {p["id"] for n, p in sur if has(n, t) and (p["team"] in on or (not on and len(n) > 5))})[:6]
    return items

def trained(items, players, teams, now):
    """What the news says about each player's training, newest story first: {id: {s: "missed" or "back", title, url, date}}."""
    names, near, own = {}, clubs(teams), {p["id"]: (p["own"], p["team"]) for p in players}; out = {}
    for p in players:
        w = plain(p["full"]).split()
        for n in {plain(p["name"]), " ".join(w), w[-1], " ".join(w[-2:]), " ".join(w[:2]), f"{w[0]} {w[-1]}"}:
            if len(n) > 3: names.setdefault(n, set()).add(p["id"])
    def who(ids, on):
        """Several players can share a surname: take the one at a club in the headline, or else the one nearly everybody means."""
        ids = sorted({i for i in ids if own[i][1] in on} or ids, key=lambda i: -own[i][0]); return ids[0] if len(ids) == 1 or own[ids[0]][0] >= max(1, 10 * own[ids[1]][0]) else None
    for it in sorted(items, key=lambda i: i["date"], reverse=True):
        if it["source"] == "FPL" or dt.datetime.fromisoformat(it["date"]) < now - dt.timedelta(days=TRAIN_DAYS): continue
        text = plain(f"{it['title']}. {it.get('more', '')}").replace("\u2019", "'"); on = {c for c, ns in near.items() if any(has(n, text) for n in ns)}
        for part in re.split(r"[;,:!?]|\.\s| but | while | as ", text):
            s = training(part)
            if not s: continue
            at = re.search(MISSED if s == "missed" else BACK, part).start(); found = {}
            for n, ids in names.items():      # the player comes before the training: "Haaland missed training"
                m = has(n, part[:at])
                if m: found.setdefault(m.end(), []).append((len(n), who(ids, on)))
            for i in {max(f, key=lambda x: x[0])[1] for f in found.values()} - {None}:
                out.setdefault(i, dict(s=s, title=it["title"], url=it["url"], date=it["date"]))
    return out

if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--data", default="../site/data.json"); a.add_argument("--prev"); a.add_argument("--out", default="../site/news.json"); a.add_argument("--add"); o = a.parse_args()
    now = dt.datetime.now(dt.timezone.utc); D = json.load(open(o.data)); load = lambda f: json.load(open(f)) if f and os.path.exists(f) else None
    old = load(o.out) or {"items": []}; items, errors = feeds()
    items += flag_changes(D, load(o.prev), now.isoformat(timespec="minutes")) + (load(o.add) or [])
    seen, out = set(), []
    for i in sorted(tag(items + old["items"], D["players"], D["teams"]), key=lambda i: i["date"], reverse=True):
        k = plain(i["title"])
        if re.search(SKIP, i["title"], re.I) or k in seen or not i["url"].startswith("https://") or dt.datetime.fromisoformat(i["date"]) < now - dt.timedelta(days=KEEP_DAYS): continue
        seen.add(k); out.append(i)
    # the summary under a headline is read for training news, then dropped
    train = {str(i): t for i, t in trained(out, D["players"], D["teams"], now).items()}
    for i, t in (old.get("training") or {}).items():
        if dt.datetime.fromisoformat(t["date"]) > now - dt.timedelta(days=TRAIN_DAYS) and (i not in train or t["date"] > train[i]["date"]): train[i] = t
    for i in out: i.pop("more", None)
    json.dump(dict(updated=now.isoformat(timespec="minutes"), errors=errors, items=out[:150], training=train), open(o.out, "w"), ensure_ascii=False, indent=0)
    print(len(out), "stories;", len(train), "with training news;", "feeds not reached:", errors or "none")
