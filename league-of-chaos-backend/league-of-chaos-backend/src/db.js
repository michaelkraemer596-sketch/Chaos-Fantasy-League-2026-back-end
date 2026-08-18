const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const db = new Database(path.join(__dirname, '..', 'league.db'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY,
  slot INTEGER UNIQUE NOT NULL,       -- 1..12, fixed ticket number
  name TEXT,
  manager TEXT,
  color TEXT,
  motto TEXT,
  claimed INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  pos TEXT NOT NULL,                  -- QB, RB, WR, TE, K, DST
  nfl_team TEXT NOT NULL,             -- e.g. KC, SF, BUF
  external_id TEXT,                   -- id in the live stats provider, filled by sync
  drafted_by INTEGER,                 -- team id, NULL = free agent
  UNIQUE(name, nfl_team)
);

CREATE TABLE IF NOT EXISTS draft_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  draft_order TEXT,                   -- JSON array of team ids, pick 1..12
  current_pick INTEGER DEFAULT 0,
  total_rounds INTEGER DEFAULT 14,
  started INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS season_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  current_week INTEGER DEFAULT 1,
  season_year INTEGER DEFAULT 2026
);

-- One row per player per week: raw stat line (JSON) + computed fantasy points
CREATE TABLE IF NOT EXISTS player_week_stats (
  id INTEGER PRIMARY KEY,
  player_id INTEGER NOT NULL,
  week INTEGER NOT NULL,
  stat_line TEXT,                     -- raw JSON from the stats provider
  fantasy_points REAL,
  UNIQUE(player_id, week)
);

-- Each team's starting lineup for a given week (slot -> player id)
CREATE TABLE IF NOT EXISTS lineups (
  id INTEGER PRIMARY KEY,
  team_id INTEGER NOT NULL,
  week INTEGER NOT NULL,
  slot TEXT NOT NULL,                 -- QB, RB1, RB2, WR1, WR2, TE, FLEX, DST, K
  player_id INTEGER,
  UNIQUE(team_id, week, slot)
);

-- Team's total fantasy score for a week (sum of starting lineup)
CREATE TABLE IF NOT EXISTS team_week_scores (
  id INTEGER PRIMARY KEY,
  team_id INTEGER NOT NULL,
  week INTEGER NOT NULL,
  total REAL,
  UNIQUE(team_id, week)
);

-- Weekly Insanity rule state (which rules are on) and a log of automated moves
CREATE TABLE IF NOT EXISTS rules (
  id INTEGER PRIMARY KEY,
  key TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  enabled INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS dice_log (
  id INTEGER PRIMARY KEY,
  week INTEGER NOT NULL,
  die_roll INTEGER NOT NULL,
  slot_key TEXT NOT NULL,
  moves TEXT NOT NULL,                -- JSON array of {fromTeamId, toTeamId, playerId}
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS shotgun_pile (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  count INTEGER DEFAULT 0
);
`);

// seed fixed rows
const teamCount = db.prepare('SELECT COUNT(*) c FROM teams').get().c;
if (teamCount === 0) {
  const insert = db.prepare('INSERT INTO teams (slot, claimed) VALUES (?, 0)');
  for (let i = 1; i <= 12; i++) insert.run(i);
}
db.prepare('INSERT OR IGNORE INTO draft_state (id, draft_order, current_pick, total_rounds, started) VALUES (1, NULL, 0, 14, 0)').run();
db.prepare('INSERT OR IGNORE INTO season_state (id, current_week, season_year) VALUES (1, 1, ?)').run(Number(process.env.SEASON_YEAR) || 2026);

const CORE_RULES = [
  ['dice_roll_of_betrayal', 'The Dice Roll of Betrayal', "Every Tuesday, roll a 7-sided die (1=QB,2=RB1,3=RB2,4=WR1,5=WR2,6=TE,7=FLEX). Rank teams by that week's score; the slot's player trickles from each rank to the next-lowest rank, wrapping from last back to first.", 1],
  ['wandering_kickers', 'Wandering Kickers', 'Kickers are automatically swapped out each week â€” no team may use the same kicker twice in a season.', 1],
  ['combo_breaker_rain_showers', 'Combo-Breaker Rain Showers', "Win three weeks in a row and receptions stop earning points for you until the streak breaks.", 1],
  ['kings_blessing', "The King's Blessing", 'The single highest-scoring player of the week loses 10 points the following week; that owner reassigns the 10 points to a team of their choosing.', 1],
  ['urchins_hope', "The Urchin's Hope", 'The single lowest-scoring player of the week may pull one benched player back into scoring the following week.', 1],
  ['book_of_rules', 'The Book of Rules', 'Rules can be added or changed mid-season by majority vote. Whoever proposes it adds a shotgunned beer to their pile.', 1]
];
const ruleInsert = db.prepare('INSERT OR IGNORE INTO rules (key, title, description, enabled) VALUES (?,?,?,?)');
for (const r of CORE_RULES) ruleInsert.run(...r);

// Auto-seed the real NFL player pool on first boot. This used to require
// running `npm run seed` by hand after deploying â€” some hosts (like
// Railway's free tier) don't give you an easy shell to do that, so instead
// we just check on every startup and seed automatically if it's still empty.
// Safe to run every time: INSERT OR IGNORE means it won't duplicate players
// on later boots once they're already there.
const playerCount = db.prepare('SELECT COUNT(*) c FROM players').get().c;
if (playerCount === 0) {
  const seedPath = path.join(__dirname, '..', 'data', 'players.seed.json');
  if (fs.existsSync(seedPath)) {
    const raw = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
    const insertPlayer = db.prepare('INSERT OR IGNORE INTO players (name, pos, nfl_team) VALUES (?, ?, ?)');
    let seeded = 0;
    for (const [name, pos, team] of raw) {
      const info = insertPlayer.run(name, pos, team);
      if (info.changes) seeded++;
    }
    console.log(`[db] Auto-seeded ${seeded} players on first boot.`);
  } else {
    console.warn('[db] players.seed.json not found â€” player pool will be empty until seeded.');
  }
}

module.exports = db;


