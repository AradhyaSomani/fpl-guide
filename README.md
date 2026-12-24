# FPL guide

- `engine/` trains the models and writes `site/data.json` (`data.py` loads, `goals.py` goals for/against, `points.py` player points, `solver.py` best squads, `predict.py` runs it all, `news.py` news and injury changes, `evaluate.py` the accuracy test).
- `site/` is the website. `engine.js` has the transfer and planning logic, `season.js` looks back at past gameweeks, `store.js` saves each person's plans, `app.js` runs the page, and `api/` has the team ID and history lookups.
- `serve.mjs` runs the site on your own computer: `node serve.mjs`.
- `refresh.sh` updates everything. `setup/daily.yml` runs it every day on GitHub, once you have put it in place (step 2 in `SETUP.md`).
- `SETUP.md` has the steps for GitHub, Vercel and Google login. `schema.sql` sets up the login database.

Only the 2026-27 FPL forecast is a fair benchmark. The archived 2025-26 one is blank for most weeks and saved after the matches in the rest.
