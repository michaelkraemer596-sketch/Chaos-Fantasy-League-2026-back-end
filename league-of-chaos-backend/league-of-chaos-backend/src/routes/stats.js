const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../adminAuth');
const { runWeeklySync } = require('../weeklySync');

const router = express.Router();

// GET /api/stats/season — current week + year
router.get('/season', (req, res) => {
  res.json(db.prepare('SELECT * FROM season_state WHERE id = 1').get());
});

// GET /api/stats/week/:week/scores — every team's total for that week
router.get('/week/:week/scores', (req, res) => {
  const rows = db.prepare(`
    SELECT t.id as teamId, t.name, tws.total
    FROM team_week_scores tws JOIN teams t ON t.id = tws.team_id
    WHERE tws.week = ? ORDER BY tws.total DESC
  `).all(req.params.week);
  res.json(rows);
});

// GET /api/stats/week/:week/lineups/:teamId — that team's starting lineup + points
router.get('/week/:week/lineups/:teamId', (req, res) => {
  const rows = db.prepare(`
    SELECT l.slot, p.id as playerId, p.name, p.pos, p.nfl_team, pws.fantasy_points
    FROM lineups l
    LEFT JOIN players p ON p.id = l.player_id
    LEFT JOIN player_week_stats pws ON pws.player_id = p.id AND pws.week = l.week
    WHERE l.team_id = ? AND l.week = ?
  `).all(req.params.teamId, req.params.week);
  res.json(rows);
});

// POST /api/stats/week/:week/sync — admin: manually run the full weekly pipeline
// (stats fetch -> scoring -> lineups -> team totals -> dice roll if enabled).
// This is exactly what the Tuesday cron job calls automatically.
router.post('/week/:week/sync', requireAdmin, async (req, res) => {
  try {
    const summary = await runWeeklySync(Number(req.params.week));
    res.json(summary);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/stats/dice-log — history of every Dice Roll of Betrayal that's run
router.get('/dice-log', (req, res) => {
  const rows = db.prepare('SELECT * FROM dice_log ORDER BY week DESC').all();
  res.json(rows.map((r) => ({ ...r, moves: JSON.parse(r.moves) })));
});

module.exports = router;
