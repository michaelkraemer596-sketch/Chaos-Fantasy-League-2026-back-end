require('dotenv').config();
const { runWeeklySync } = require('../src/weeklySync');

const week = Number(process.argv[2]);
if (!week) {
  console.error('Usage: npm run sync-week -- <weekNumber>');
  process.exit(1);
}

runWeeklySync(week)
  .then((summary) => {
    console.log(JSON.stringify(summary, null, 2));
    process.exit(0);
  })
  .catch((err) => {
    console.error('Sync failed:', err);
    process.exit(1);
  });
