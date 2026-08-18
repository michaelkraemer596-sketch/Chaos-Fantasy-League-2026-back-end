const fs = require('fs');
const path = require('path');
const db = require('../src/db');

const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'players.seed.json'), 'utf8'));

const insert = db.prepare('INSERT OR IGNORE INTO players (name, pos, nfl_team) VALUES (?, ?, ?)');
let count = 0;
for (const [name, pos, team] of raw) {
  const info = insert.run(name, pos, team);
  if (info.changes) count++;
}

console.log(`Seeded ${count} new players (${raw.length} total in seed file).`);
console.log('Reminder: this list reflects rosters as of the assistant\'s training data and');
console.log('may be stale by the time your season starts (trades, free agency, the rookie');
console.log('draft, injuries). Run scripts/refreshFromProvider.js against a live stats');
console.log('provider before draft night to bring it up to date.');
