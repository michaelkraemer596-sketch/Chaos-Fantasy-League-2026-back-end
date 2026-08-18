// Run this before draft night to bring the player pool up to date against a
// real live provider: adds players the static seed missed (rookies, offseason
// signings) and backfills external_id so weeklySync can match stat rows by ID
// instead of name+team (more reliable once your season is underway).
//
// Usage: STATS_PROVIDER=sportsdata SPORTSDATA_API_KEY=xxx node scripts/refreshFromProvider.js

require('dotenv').config();
const axios = require('axios');
const db = require('../src/db');

async function main() {
  if ((process.env.STATS_PROVIDER || 'mock') !== 'sportsdata') {
    console.log('STATS_PROVIDER is not "sportsdata" — nothing to refresh. Set it in .env and provide SPORTSDATA_API_KEY.');
    return;
  }
  const apiKey = process.env.SPORTSDATA_API_KEY;
  const season = process.env.SEASON_YEAR || '2026';
  const url = `https://api.sportsdata.io/v3/nfl/scores/json/Players?key=${apiKey}`;
  console.log(`Fetching current player list for ${season} from SportsData.io...`);
  const { data } = await axios.get(url);

  const upsert = db.prepare(`
    INSERT INTO players (name, pos, nfl_team, external_id) VALUES (?,?,?,?)
    ON CONFLICT(name, nfl_team) DO UPDATE SET external_id = excluded.external_id
  `);

  const RELEVANT_POS = new Set(['QB', 'RB', 'WR', 'TE', 'K']);
  let added = 0;
  for (const p of data) {
    if (!RELEVANT_POS.has(p.Position)) continue;
    if (p.Status !== 'Active') continue;
    upsert.run(p.Name, p.Position, p.Team, String(p.PlayerID));
    added++;
  }
  console.log(`Synced ${added} active skill-position players. D/ST rows still need to be`);
  console.log('added or matched by hand (team defenses are usually a separate provider endpoint).');
}

main().catch((err) => {
  console.error('Refresh failed:', err.message);
  process.exit(1);
});
