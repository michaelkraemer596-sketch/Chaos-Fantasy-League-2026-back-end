# League of Chaos — Backend

Real NFL player pool, a scoring engine that implements the full League of
Chaos rulebook, and an automated weekly pipeline that pulls stats, scores
every player, builds starting lineups, and runs the Dice Roll of Betrayal —
on a schedule, every Tuesday, once it's deployed somewhere that stays running.

## What's actually live vs. what needs a piece from you

| Piece | Status |
|---|---|
| Draft pool of real NFL players (256, all 32 teams) | ✅ Seeded, works today |
| Custom scoring engine (every Added/Removed point rule) | ✅ Done, tested |
| Auto starting lineups, team totals, Dice Roll trickle | ✅ Done, tested |
| Weekly automation (cron) | ✅ Done — but only runs while this server is running somewhere |
| **Live NFL stats** | ⚠️ Needs a stats-provider API key (see below) |
| **A URL your league can actually use** | ⚠️ Needs you to deploy this somewhere (see Deployment) |
| Player pool being 100% current | ⚠️ Seed reflects training-data knowledge — refresh before draft night |

## Quick start (test it locally right now, no API key needed)

```bash
npm install
cp .env.example .env
npm run seed          # loads the 256 real players into a local SQLite file
npm run dev            # starts the API on http://localhost:4000
```

With `STATS_PROVIDER=mock` (the default in `.env.example`), the weekly sync
generates plausible fake stat lines instead of calling a real API — this
lets you test signups, drafting, scoring, and the Dice Roll end-to-end before
the season starts or before you've paid for a stats subscription.

Every write endpoint (claiming aside) needs the admin token you set in `.env`:

```
Authorization: Bearer <ADMIN_TOKEN>
```

## Getting live NFL stats

1. Sign up at a provider — [SportsData.io](https://sportsdata.io) has a
   documented NFL API and is what `src/statsProvider.js` is written against.
   Others (nflverse, SportGrid, ESPN's unofficial API) would need a new
   adapter class in that same file, same interface.
2. Put your key in `.env`:
   ```
   STATS_PROVIDER=sportsdata
   SPORTSDATA_API_KEY=your-real-key
   ```
3. Before draft night, run `node scripts/refreshFromProvider.js` — it pulls
   the provider's current active roster and backfills anything the static
   seed missed (rookies, offseason signings) plus each player's provider ID.
4. **Verify field names.** `statsProvider.js`'s `_normalize()` maps the
   provider's JSON fields onto our scoring engine's expected shape based on
   SportsData.io's documented structure — APIs do drift, so run one manual
   sync (`npm run sync-week -- 1`) after Week 1 and sanity-check the numbers
   against a real box score before trusting it unattended.
5. Four rules have no equivalent in any stats feed and need a manual
   override: player leaves injured before half, palindrome final score,
   ejection, and QB tackle. There's no endpoint for these yet — flag if you
   want a small admin UI to log them by hand each week.

## Running the weekly pipeline

Automatically: the scheduler in `src/scheduler.js` fires every Tuesday at
9:00am server time and runs the full pipeline, then advances the season's
current week.

Manually (for testing, or to catch up on a missed week):
```bash
npm run sync-week -- 3
```
Or via the API:
```bash
curl -X POST localhost:4000/api/stats/week/3/sync -H "Authorization: Bearer <token>"
```

Each run: fetches stats for every drafted player → scores them with the full
rulebook → auto-builds each team's starting lineup → totals each team's
score → runs the Dice Roll of Betrayal if it's toggled on.

## API overview

- `GET /api/teams` · `POST /api/teams/:slot/claim` — the 12-ticket signup
- `GET /api/players?pos=RB&search=jones&freeAgentsOnly=true`
- `GET /api/draft` · `POST /api/draft/order` · `POST /api/draft/pick` · `POST /api/draft/reset`
- `GET /api/stats/week/:week/scores` · `GET /api/stats/week/:week/lineups/:teamId`
- `POST /api/stats/week/:week/sync` — manual trigger for the full pipeline
- `GET /api/stats/dice-log` — history of every trickle that's run
- `GET /api/rules` · `POST /api/rules/:key/toggle`
- `GET /api/rules/shotgun-pile` · `POST /api/rules/shotgun-pile`

## Deployment (so this actually stays running)

This chat environment can't host a public, always-on server — you'll need to
put this somewhere that does. Simplest options, roughly easiest first:

- **Railway** or **Render** — connect a GitHub repo, set the env vars from
  `.env.example` in their dashboard, deploy. Both have a free tier that's
  plenty for a 12-team league.
- **Fly.io** — similar, a bit more CLI-driven.
- **A cheap VPS** (Hetzner, DigitalOcean) if you want full control — install
  Node, `pm2 start src/server.js` to keep it alive, point a domain at it.

SQLite (used here) is a single file (`league.db`) — that's fine for this
scale, but most of these hosts wipe local disk on redeploy, so if you go this
route, either use their persistent volume feature or swap in a hosted
Postgres (a bigger change, ask me if you want it).

## Connecting the existing front-end

The single-file `league-of-chaos.html` site currently generates its own fake
players and keeps everything in browser memory. Once this backend is
deployed somewhere with a real URL, I can rewire that front-end to call these
endpoints instead — real players in the draft board, real scores on a
standings page, and a live Dice Roll log — just say the word once you've got
it deployed (or want me to pick a host and set it up).
