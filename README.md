# FPL Guide

A Fantasy Premier League site with its own machine learning model. It predicts points for every player over the next eight gameweeks, finds the best squad those predictions allow, and plans transfers, captains and chips for any FPL team. It also follows your points and rank live while matches are on.

**Live site: [fpl-guide.vercel.app](https://fpl-guide.vercel.app)**. It's free, and you only need an account for leagues or to open your plans on another device.

![Best XI for gameweek 19, with captain picks](docs/best-xi.png)

## At a glance

- **Better picks than FPL's own forecast.** This season, the model's top 15 picks each gameweek have averaged 5.23 points, against 4.25 for FPL's forecast.
- **125,000 rows of training data**, one for each player in each match since 2022-23. The model trains again from scratch every day.
- **13 models in one prediction:** eleven LightGBM models and two Poisson regressions, using about 100 inputs.
- **An exact optimiser** picks the best legal squad, and a fast version of it runs in the browser for your own budget.
- **Live points checked against FPL:** exact for all 262 past team scores tested, including bonus, automatic subs and chips.
- **No framework and no build step.** The site is plain HTML, CSS and JavaScript with a small set of serverless functions.

## What you can do

- **Best XI:** see the strongest squad £100m can buy for each gameweek, plus captain picks, cheap picks and a wildcard squad. When a star costs too much to make it, you can see the best team with them in it.
- **My team:** enter any FPL team ID to load that squad, then plan subs, captains, transfers and chips for the next six gameweeks.
  - **Transfers:** get suggestions ranked by the points they add, or let the site plan every week for you. If you can't afford a player, it finds a second transfer that pays for them.
  - **Best 11:** see which 11 of your 15 to start, and which subs gain points.
  - **Free Hit and Wildcard:** start from the model's best squad for your real budget or from your own 15. You can also remove everyone, pick the players you want and let the model fill the rest.
  - **Past gameweeks:** look back at your points, captains, chips and transfers.
- **Live:** follow scores, your points and your rank, updated every 30 seconds with bonus as it stands and automatic subs. A feed shows what each goal, assist, card and bonus change does for you against teams around your rank. Mini-league tables are live too, and you can open any rival's team.
- **Friends league:** create a league, share the link, and predict scores and goalscorers for points. No money is involved.
- **Matches:** see expected goals and the win, draw and loss chances for every fixture.
- **Players:** search and sort everyone by predicted points, xG, xA, clean sheets, defensive points and more. Tap a player for their season stats, fixtures and the prediction for each match.
- **News:** read the day's injuries, transfers and Premier League headlines.

![My team, with six gameweeks of predictions and suggested transfers](docs/planner.png)

## How accurate is it?

Each past gameweek was predicted using only what was known before its deadline. This covers gameweeks 2 to 18 of 2026-27 and 2 to 38 of 2025-26.

| | This model | FPL's own forecast | Recent form |
|---|---|---|---|
| Average points of its top 15 picks, 2026-27 so far | **5.23** | 4.25 | 4.20 |
| Average points of its top 15 picks, 2025-26 | **5.02** | not available | 4.03 |
| Average miss per regular starter, 2026-27 so far | **2.33** | 2.60 | 2.53 |
| Average miss per regular starter, 2025-26 | **2.32** | not available | 2.51 |
| Rank correlation for regular starters, 2026-27 so far | **0.30** | 0.20 | 0.15 |
| Rank correlation for regular starters, 2025-26 | **0.33** | not available | 0.14 |

For the average miss, lower is better. Rank correlation measures how well each forecast put players in the right order, where 0 is guessing and 1 is perfect. The regular starter rows use about 8,400 predictions. FPL's old forecasts for 2025-26 weren't saved properly, so they can't be compared.

The test repeats by itself after every finished gameweek, and the site's Accuracy tab has the newest numbers. Two things to keep in mind:

- One player's score in one week is mostly luck, so expect misses of about two points either way.
- The model was improved using these same two seasons, so future results may be slightly worse than the table.

## How the model works

### 1. Team goals

A ridge Poisson regression rates each club's attack and defence and adds home advantage. It learns from a mix of 75% expected goals and 25% actual goals, because xG is the steadier signal. A match counts half as much after 20 gameweeks. Promoted clubs start from a level learned from earlier promoted clubs, until they have enough matches of their own.

This gives the expected goals for both sides of every fixture, and from those the clean sheet, win, draw and loss chances.

### 2. Player predictions

Each part of a player's score has its own model:

| Prediction | Model |
|---|---|
| Chance of playing, and of playing 60 minutes | Two LightGBM classifiers |
| Minutes on the pitch | LightGBM |
| Expected goals and assists | Two LightGBM models with a Tweedie loss, which suits numbers that are mostly zero |
| Chances created | LightGBM with a Poisson loss |
| Defensive points | LightGBM classifier that starts from how often each position is earning them this season |
| Bonus and cards | Two LightGBM models |
| Saves | Poisson regression, because there are too few goalkeepers for trees to beat a simple formula |

The inputs include short and long-term form, per-90 rates, shots, touches in the box, penalty and corner duties, price, ownership, days of rest, which team-mates are out, and which players FPL managers are buying and selling that week. Per-90 rates are pulled towards the average for the position until a player has enough minutes. Minutes in European and domestic cups help to predict who starts and for how long, and pre-season minutes do the same for gameweek 1.

Each side's player xG is then scaled towards what the team goals model expects, so the two agree.

### 3. Points, predicted two ways

One prediction adds the parts up using FPL's scoring rules. A separate LightGBM model predicts points directly. The final number is the average of the two. On its own, adding up the parts picked slightly better last season but clearly worse this season, so the average is the steadier choice.

### 4. Availability

FPL's injury and suspension flags, including expected return dates, lower the prediction for players who may miss out. The daily job also reads headlines for players who missed training. If FPL shows no flag for them yet, the model takes 75% as their chance of being available. That is a fixed rule, because no archive says who trained in past seasons.

### 5. Later gameweeks

Form says who plays next, but it says less about who still plays a month later. Regulars get injured or lose their place, and others get in. So the chance of playing moves towards the average with each gameweek ahead, by an amount measured on forecasts made in three seasons. Without this step, predictions for regular starters three to six gameweeks ahead were 5 to 18% too high. With it, they were within 7%, tested on seasons it wasn't fitted on.

Injured players need the opposite: most of them come back. When FPL gives no return date, another LightGBM model predicts how likely the player is to be back one to seven gameweeks later, learned from what happened to every player since 2023-24.

### 6. Best squads

An integer programme chooses the 15 players, the XI and the captain together, within the budget, the position limits and three players per club. For a wildcard it does this over six gameweeks at once.

Your own team needs an answer straight away, so a faster search runs in the browser. It builds squads at many trade-offs between points and price, then improves the best ones by swapping one or two players at a time. Over 72 test cases it averaged 0.01 points short of the exact answer, was never more than 0.34 short, and took about a tenth of a second.

![Haaland's player card, with the prediction for each fixture ahead](docs/player.png)

### What didn't make it

As a rule, a change stays only if it improves the predictions in both 2025-26 and 2026-27. These were built, tested and left out:

- Random forests and XGBoost in place of LightGBM
- A separate model for each position
- Goals and xG from cup matches, and tiredness after a midweek match
- Bookmakers' odds, where the gain was too small and free prices come too late
- Special treatment for top forwards
- How much each opponent gives away to each position, and recent price changes
- More tuning of the settings, which gained no more than changing the random seed did

## How live points and rank work

The site works out bonus, automatic subs, captaincy and chips itself, using FPL's rules. Checked against finished gameweeks, bonus was right in all 160 matches, and points were exact for all 262 team scores.

The rank shown is FPL's own whenever FPL has counted the same points for you as the site has. When it hasn't, for example because an automatic sub is still to come, the site estimates it. It scores 320 real teams from the top to the bottom of the overall table and works out how many teams are ahead of you. Compared with FPL's own rank for 80 other teams, the typical miss was 1 to 6%, and larger inside the top few hundred.

Teams from that sample near your rank also give the points to beat, the popular captains and what each player is worth to you.

## How it's built

```mermaid
flowchart TB
    subgraph data [Public data]
        direction LR
        A[FPL player and match data] ~~~ B[Cup and European minutes] ~~~ C[News and injury flags]
    end
    subgraph job [Daily job on GitHub Actions]
        direction LR
        D[Check the data] --> E[Team goals model] --> F[Player models] --> G[Squad optimiser]
        F --> H[Accuracy test]
    end
    subgraph web [Website on Vercel]
        direction LR
        J[Serverless functions] --> K[Pages and planner in the browser]
    end
    data --> job
    job -- predictions as JSON --> web
    L[Official FPL API] --> web
    web <--> M[(Supabase: accounts, plans, leagues)]
```

| Layer | Technology |
|---|---|
| Model | Python, pandas, NumPy, SciPy, scikit-learn, LightGBM |
| Optimiser | PuLP with the CBC solver, plus a JavaScript search for the browser |
| Website | HTML, CSS and JavaScript, with light and dark mode |
| Server | Eight Node.js functions on Vercel |
| Accounts and leagues | Supabase: PostgreSQL, and sign-in with Google or email |
| Automation | GitHub Actions, every day |

### Reliability

- **Damaged data never goes live.** The daily job checks what comes in and what goes out: missing minutes or xG, impossible prices, unlikely scores, or a sudden loss of players. If something looks wrong, it stops and yesterday's predictions stay up.
- **Busy match days are planned for.** Visitors asking for the same thing share one request to FPL. Refused requests are tried again after a growing pause, and requests stop briefly when FPL is down.
- **Plans survive.** They save in the browser without an account, or to your account if you sign in. Every saved plan is checked again when it loads.

### Security and fair play

- **Private by default.** Row-level security means only you can read or change your saved plan. League data can only be reached through database functions that check who is asking.
- **No late picks.** The database records when each league prediction was saved. A prediction saved after kick-off scores nothing, and friends can't see yours until the match starts.
- **No outside scripts.** A strict content security policy only lets the site's own code run. Fonts and libraries are served from the site itself, and there is no analytics or ad tracking.

### Project structure

| Path | What it does |
|---|---|
| `engine/data.py` | Downloads and joins the data, keeping only what was known before each deadline |
| `engine/goals.py` | Team goals model |
| `engine/points.py` | Player models and inputs |
| `engine/solver.py` | Exact squad optimiser |
| `engine/evaluate.py` | Accuracy test on past gameweeks |
| `engine/news.py` | Headlines, training news and injury changes |
| `site/` | The website, including the planner, live scoring and league rules |
| `site/api/` | Functions that fetch teams, results and live points from FPL |
| `schema.sql` | Database tables, access rules and league functions |

## Credits

Data comes from [FPL Core Insights](https://github.com/olbauday/FPL-Core-Insights), [vaastav's FPL archive](https://github.com/vaastav/Fantasy-Premier-League) and the [official FPL site](https://fantasy.premierleague.com). News headlines link to BBC Sport and Sky Sports.

This is a free fan project. It isn't affiliated with the Premier League or Fantasy Premier League.
