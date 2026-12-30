# FPL Guide

Predicted points for every Fantasy Premier League player, the best XI for each gameweek, and a transfer planner for your own team. The predictions come from a model trained on every season since 2022-23, and they update every day.

**Live site: [fpl-guide.vercel.app](https://fpl-guide.vercel.app)**. It's free, and you only need an account for leagues or to open your plans on another device.

![Best XI for gameweek 17, with captain picks](docs/best-xi.png)

## What you can do

- **Best XI:** see the strongest squad £100m can buy for each gameweek, plus captain picks, cheap picks and a wildcard squad. When a star costs too much to make it, you can see the best team with them in it.
- **My team:** enter any FPL team ID to load that squad, get transfer suggestions, and plan subs, captains, transfers and chips for the next six gameweeks. See the best 11 of your 15 and the subs that gain points. Save the transfers you've made on FPL so your squad matches, and reverse them if you change your mind. **Transfers available** lists everyone you can afford, with the points each one would add. If you can't afford someone, the site suggests a second transfer that frees up the money and can plan both. On a Free Hit or Wildcard, start from the model's best squad for your own budget or from your own 15, then change anyone you like, or remove all 15 and pick from an empty pitch. Past gameweeks show the points, captains, chips and transfers you made.
- **Live:** scores, your points and your rank while matches are on, updated every 30 seconds with bonus as it stands and automatic subs. A feed shows each goal, assist, card and bonus change, and what it does for you against teams around your rank. You also get the points you need for a green arrow, the players helping and hurting you, every player's points in each match, and live mini-league tables where you can open any rival's team. My team shows the live points too.
- **Friends league:** create a league, share the link, and predict scores and goalscorers for points. You can be in up to 10 leagues and switch between them, and one set of predictions counts in all of them. No money is involved.
- **Matches:** expected goals and win, draw and loss chances for every fixture.
- **Players:** search and sort everyone by predicted points, xG, xA, clean sheets, defensive points and more. Tap any player, anywhere on the site, for their season stats, the next eight fixtures and the model's prediction for each.
- **News:** daily injuries, transfers and Premier League headlines.

![Planner with suggested transfers](docs/planner.png)

## How accurate is it?

Every past gameweek was predicted using only what was known before its deadline. The table covers gameweeks 2 to 16 of 2026-27. The test repeats by itself after each finished gameweek, and the site's Accuracy tab always has the newest numbers.

| | This model | FPL's own forecast | Recent form |
|---|---|---|---|
| Average points of its top 15 picks, 2026-27 so far | **5.01** | 4.27 | 4.18 |
| Average points of its top 15 picks, 2025-26 | **5.04** | not available | 4.03 |
| Average miss per regular starter, 2026-27 so far | **2.34** | 2.62 | 2.54 |
| Average miss per regular starter, 2025-26 | **2.32** | not available | 2.51 |

For the average miss, lower is better. FPL's old forecasts for 2025-26 weren't saved properly, so they can't be compared.

Two things to keep in mind. A single player's score in one week is mostly luck, so expect misses of about two points either way. The model was also improved using these same two seasons, so future results may be slightly worse than the table.

## How the model works

The model is trained again from scratch every day on all matches played so far, so each gameweek's results count towards the next one's predictions.

1. **Team goals.** A Poisson regression rates each side's attack and defence, with home advantage. Recent matches count more, and it learns from a mix of xG and actual goals.
2. **Player parts.** Separate models predict minutes, goals, assists, chances created, saves, bonus, cards and defensive points for each player. Most use LightGBM. Clean sheets and goals conceded come from the team goals model.
3. **Points, two ways.** One prediction adds those parts up using FPL's scoring rules. A second model predicts points directly. The final number is the average of the two.
4. **Availability.** FPL's injury and suspension flags, including expected return dates, lower the prediction for players who may miss out. If a headline says a player missed training since the club's last match and FPL shows no flag, the model takes 75% as the chance of being available. That is a fixed rule, because no archive says who trained in past seasons.
5. **Best squads.** An integer programme picks the 15 players, XI and captain with the most predicted points within the budget and FPL's squad rules.

Minutes in the Champions League, Europa League, Conference League, FA Cup and EFL Cup help to predict who starts and for how long. Pre-season minutes do the same for gameweek 1. Goals and xG in those matches, and tiredness after a midweek match, were tested too. They didn't make the predictions better in both seasons, so they are left out.

## How the live rank works

The site shows FPL's own rank whenever FPL has counted the same points for you as the site has. When it hasn't, for example because an automatic sub is still to come, the site estimates your rank. It scores 320 real teams from the top to the bottom of the overall table with the points, bonus and automatic subs as they stand, then works out how many teams are ahead of you. Compared with FPL's own rank for 80 other teams, the typical miss was 1 to 6%, and larger inside the top few hundred.

The teams in that sample closest to your rank also give the points to beat, the popular captains and what each player is worth to you.

## Run it on your computer

You need [Node.js](https://nodejs.org) 18 or newer. There is nothing to install or build.

```bash
git clone https://github.com/AradhyaSomani/fpl-guide.git
cd fpl-guide
node serve.mjs
```

Then open http://localhost:4567.

### Retrain the model

This downloads the latest data, trains the models and writes new predictions into `site/`. Use Python 3.13. On a Mac, LightGBM also needs `brew install libomp`.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
bash refresh.sh
```

The accuracy test above also runs here when a gameweek has finished since the last one, which adds about 5 minutes. If you change the model, run `RETEST=1 bash refresh.sh` to repeat it straight away. Keep a change only if it helps in both seasons.

## How it's built

| Path | What it does |
|---|---|
| `engine/` | Python: downloads the data, trains the models, picks the best squads and collects the news |
| `site/` | The website, in plain HTML, CSS and JavaScript with no framework |
| `site/api/` | Small Vercel functions that look up teams, past gameweeks, match results and live points from FPL. If FPL refuses one, the page asks again through `spare.js` |
| `schema.sql` | Supabase database for accounts, saved plans and friends leagues |
| `refresh.sh` | Runs the whole update |
| `.github/workflows/daily.yml` | Runs `refresh.sh` every day on GitHub Actions and commits the new data |

Each push goes live on Vercel. If a download is damaged or incomplete, the update refuses to save it and the site keeps the previous day's predictions.

### Host your own copy

1. Fork the repo and import it into Vercel with **Root Directory** set to `site`.
2. For sign-in and leagues, create a Supabase project, run `schema.sql` in its SQL editor, and put your project URL and publishable key in `site/config.js`. To go without them, leave both values empty.

## Credits

Data comes from [FPL Core Insights](https://github.com/olbauday/FPL-Core-Insights), [vaastav's FPL archive](https://github.com/vaastav/Fantasy-Premier-League) and the [official FPL site](https://fantasy.premierleague.com). News headlines link to BBC Sport and Sky Sports.

This is a free fan project. It isn't affiliated with the Premier League or Fantasy Premier League.
