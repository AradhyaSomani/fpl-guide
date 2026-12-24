# FPL guide

- `engine/` trains the models and writes `site/data.json` (`data.py` loads, `goals.py` goals for/against, `points.py` player points, `solver.py` best squads, `predict.py` runs it all, `news.py` news and injury changes, `evaluate.py` the accuracy test).
- `site/` is the website. `engine.js` has the transfer and planning logic, `season.js` looks back at past gameweeks, `store.js` saves each person's plans, `friends.js` is the League page and `league.js` its points rules, `app.js` runs everything else, and `api/` has the team, history and match lookups. `vercel.json` holds the security settings.
- `serve.mjs` runs the site on your own computer: `node serve.mjs`.
- `refresh.sh` updates everything. `setup/daily.yml` runs it every day on GitHub, once you have put it in place (step 2 in `SETUP.md`).
- `SETUP.md` has the steps for GitHub, Vercel and sign-in. `schema.sql` sets up the database for sign-in, saved plans and friends leagues.
- If a download is damaged, `predict.py` refuses to save it and the site keeps yesterday's predictions.

## What the model predicts

For every player and match: minutes, goals (xG), assists (xA), chances created, goals conceded, clean sheets, defcon, saves, bonus and points. Points are the average of two models: one adds up those parts, the other predicts points directly.

After changing the model, run `RETEST=1 bash refresh.sh`. It predicts every past gameweek of this season and last using only earlier data, then updates the Accuracy page. Keep a change only if it helps in both seasons.

Only the 2026-27 FPL forecast is a fair benchmark. The archived 2025-26 one is blank for most weeks and saved after the matches in the rest.
