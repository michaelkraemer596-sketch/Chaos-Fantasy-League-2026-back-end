const cron = require('node-cron');
const db = require('./db');
const { runWeeklySync } = require('./weeklySync');

/**
 * Fires every Tuesday at 9:00am server time. Change the cron string below if
 * you want a different day/time (e.g. "0 1 * * 2" for 1am Tuesday). Server
 * timezone depends on wherever you deploy this — set TZ in your host's
 * environment if it needs to be a specific US timezone.
 */
function startScheduler() {
  cron.schedule('0 9 * * 2', async () => {
    const { current_week } = db.prepare('SELECT current_week FROM season_state WHERE id = 1').get();
    console.log(`[scheduler] Running weekly sync for week ${current_week}...`);
    try {
      const summary = await runWeeklySync(current_week);
      console.log('[scheduler] Weekly sync complete:', JSON.stringify(summary, null, 2));
      db.prepare('UPDATE season_state SET current_week = current_week + 1 WHERE id = 1').run();
    } catch (err) {
      console.error('[scheduler] Weekly sync failed:', err);
    }
  });
  console.log('[scheduler] Weekly sync scheduled for every Tuesday at 9:00am.');
}

module.exports = { startScheduler };
