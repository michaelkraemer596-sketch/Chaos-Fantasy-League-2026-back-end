const db = require('./db');
const { getProvider } = require('./statsProvider');
const { computeFantasyPoints } = require('./scoring');
const { generateAndSaveWeekLineups, runDiceRollOfBetrayal } = require('./lineups');

/**
 * Runs the full weekly pipeline for a given week:
 *   1. Pull stat lines for every drafted player from the configured provider.
 *   2. Score each one with the League of Chaos scoring engine, store it.
 *   3. Auto-build each team's starting lineup from those (or prior week's) points.
 *   4. Sum each team's lineup into a total weekly score.
 *   5. If the Dice Roll of Betrayal rule is enabled, run it.
 * Returns a summary object — this is what both the cron job and the manual
 * "sync now" API endpoint call.
 */
async function runWeeklySync(week) {
  const provider = getProvider();
  const players = db.prepare('SELECT * FROM players WHERE drafted_by IS NOT NULL').all();

  const statLines = await provider.getWeeklyStatLines(week, players);

  const upsertStat = db.prepare(`
    INSERT INTO player_week_stats (player_id, week, stat_line, fantasy_points) VALUES (?,?,?,?)
    ON CONFLICT(player_id, week) DO UPDATE SET stat_line = excluded.stat_line, fantasy_points = excluded.fantasy_points
  `);

  let scoredCount = 0;
  for (const p of players) {
    const line = statLines.get(p.id);
    if (!line) continue;
    const { total } = computeFantasyPoints(line);
    upsertStat.run(p.id, week, JSON.stringify(line), total);
    scoredCount++;
  }

  // Build this week's starting lineups now that points exist
  const lineups = generateAndSaveWeekLineups(week);

  // Total each team's lineup
  const teams = db.prepare('SELECT * FROM teams WHERE claimed = 1').all();
  const upsertTeamScore = db.prepare(`
    INSERT INTO team_week_scores (team_id, week, total) VALUES (?,?,?)
    ON CONFLICT(team_id, week) DO UPDATE SET total = excluded.total
  `);
  const teamTotals = {};
  for (const t of teams) {
    const lineup = lineups[t.id] || {};
    let total = 0;
    for (const player of Object.values(lineup)) {
      if (!player) continue;
      const row = db.prepare('SELECT fantasy_points FROM player_week_stats WHERE player_id = ? AND week = ?').get(player.id, week);
      total += row ? row.fantasy_points : 0;
    }
    total = Math.round(total * 100) / 100;
    teamTotals[t.id] = total;
    upsertTeamScore.run(t.id, week, total);
  }

  // Run the Dice Roll of Betrayal if it's switched on
  const diceRule = db.prepare("SELECT enabled FROM rules WHERE key = 'dice_roll_of_betrayal'").get();
  let diceResult = null;
  if (diceRule && diceRule.enabled && teams.length >= 2) {
    try {
      diceResult = runDiceRollOfBetrayal(week);
    } catch (err) {
      diceResult = { error: err.message };
    }
  }

  return { week, playersScored: scoredCount, teamTotals, diceResult };
}

module.exports = { runWeeklySync };
