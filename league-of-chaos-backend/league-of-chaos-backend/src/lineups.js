const db = require('./db');

const DICE_SLOTS = { 1: 'QB', 2: 'RB1', 3: 'RB2', 4: 'WR1', 5: 'WR2', 6: 'TE', 7: 'FLEX' };

/**
 * Builds an automatic starting lineup for a team for a given week, ranking
 * each drafted player by their fantasy points from the most recent prior
 * week (falls back to 0 for week 1 / players with no history yet).
 */
function autoLineup(teamId, week) {
  const roster = db.prepare('SELECT * FROM players WHERE drafted_by = ?').all(teamId);

  const priorWeek = week > 1 ? week - 1 : null;
  const pointsFor = (playerId) => {
    if (!priorWeek) return 0;
    const row = db
      .prepare('SELECT fantasy_points FROM player_week_stats WHERE player_id = ? AND week = ?')
      .get(playerId, priorWeek);
    return row ? row.fantasy_points : 0;
  };

  const byPos = (pos) =>
    roster
      .filter((p) => p.pos === pos)
      .map((p) => ({ ...p, pts: pointsFor(p.id) }))
      .sort((a, b) => b.pts - a.pts);

  const qbs = byPos('QB'), rbs = byPos('RB'), wrs = byPos('WR'), tes = byPos('TE');
  const dst = byPos('DST'), ks = byPos('K');

  const lineup = {
    QB: qbs[0] || null,
    RB1: rbs[0] || null,
    RB2: rbs[1] || null,
    WR1: wrs[0] || null,
    WR2: wrs[1] || null,
    TE: tes[0] || null,
    DST: dst[0] || null,
    K: ks[0] || null
  };

  const used = new Set(Object.values(lineup).filter(Boolean).map((p) => p.id));
  const flexPool = [...rbs.slice(2), ...wrs.slice(2), ...tes.slice(1)]
    .filter((p) => !used.has(p.id))
    .sort((a, b) => b.pts - a.pts);
  lineup.FLEX = flexPool[0] || null;

  return lineup;
}

/** Persists the auto lineup for every team for a given week. */
function generateAndSaveWeekLineups(week) {
  const teams = db.prepare('SELECT * FROM teams WHERE claimed = 1').all();
  const upsert = db.prepare(`
    INSERT INTO lineups (team_id, week, slot, player_id) VALUES (?,?,?,?)
    ON CONFLICT(team_id, week, slot) DO UPDATE SET player_id = excluded.player_id
  `);
  const result = {};
  for (const t of teams) {
    const lineup = autoLineup(t.id, week);
    result[t.id] = lineup;
    for (const [slot, player] of Object.entries(lineup)) {
      upsert.run(t.id, week, slot, player ? player.id : null);
    }
  }
  return result;
}

/** Reads the persisted lineup for a team/week back out as {slot: playerRow|null}. */
function getSavedLineup(teamId, week) {
  const rows = db.prepare('SELECT slot, player_id FROM lineups WHERE team_id = ? AND week = ?').all(teamId, week);
  const lineup = {};
  for (const r of rows) {
    lineup[r.slot] = r.player_id ? db.prepare('SELECT * FROM players WHERE id = ?').get(r.player_id) : null;
  }
  return lineup;
}

/**
 * Runs the Dice Roll of Betrayal for a given week using each team's already
 * computed total score for that week (team_week_scores). Rolls 1-7, maps to
 * a lineup slot, ranks teams by score, then rotates that slot's player one
 * rank down the standings — highest scorer's player to 2nd place, 2nd's to
 * 3rd, ... lowest scorer's player wraps all the way around to the highest
 * scorer. Persists the roster change (players.drafted_by) and a log entry.
 */
function runDiceRollOfBetrayal(week, forcedRoll = null) {
  const scores = db
    .prepare('SELECT team_id, total FROM team_week_scores WHERE week = ?')
    .all(week);
  if (scores.length < 2) {
    throw new Error('Need at least two teams with computed scores for this week before rolling.');
  }

  const ranked = scores.slice().sort((a, b) => b.total - a.total || a.team_id - b.team_id);
  const dieRoll = forcedRoll || Math.floor(Math.random() * 7) + 1;
  const slotKey = DICE_SLOTS[dieRoll];

  const lineups = ranked.map((r) => getSavedLineup(r.team_id, week));
  const missingIdx = lineups.findIndex((l) => !l[slotKey]);
  if (missingIdx !== -1) {
    return { dieRoll, slotKey, skipped: true, reason: `${ranked[missingIdx].team_id} has no player in ${slotKey} this week` };
  }

  const playersInRankOrder = lineups.map((l) => l[slotKey]);
  const rotated = [playersInRankOrder[playersInRankOrder.length - 1], ...playersInRankOrder.slice(0, -1)];

  const moves = [];
  const updatePlayerTeam = db.prepare('UPDATE players SET drafted_by = ? WHERE id = ?');

  ranked.forEach((r, i) => {
    const incoming = rotated[i];
    const outgoing = playersInRankOrder[i];
    if (incoming.id !== outgoing.id) {
      const fromTeamId = ranked[(i - 1 + ranked.length) % ranked.length].team_id;
      updatePlayerTeam.run(r.team_id, incoming.id);
      moves.push({ rank: i + 1, toTeamId: r.team_id, fromTeamId, playerId: incoming.id, playerName: incoming.name });
    }
  });

  db.prepare('INSERT INTO dice_log (week, die_roll, slot_key, moves) VALUES (?,?,?,?)').run(
    week, dieRoll, slotKey, JSON.stringify(moves)
  );

  return { dieRoll, slotKey, skipped: false, moves, standings: ranked };
}

module.exports = { DICE_SLOTS, autoLineup, generateAndSaveWeekLineups, getSavedLineup, runDiceRollOfBetrayal };
