const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../adminAuth');

const router = express.Router();

function currentSlotTeamId(order, currentPick) {
  const round = Math.floor(currentPick / order.length);
  const posInRound = currentPick % order.length;
  const roundOrder = round % 2 === 0 ? order : [...order].slice().reverse();
  return roundOrder[posInRound];
}

// GET /api/draft — current state
router.get('/', (req, res) => {
  const state = db.prepare('SELECT * FROM draft_state WHERE id = 1').get();
  const order = state.draft_order ? JSON.parse(state.draft_order) : null;
  const onClock = order ? currentSlotTeamId(order, state.current_pick) : null;
  res.json({ ...state, draft_order: order, onClockTeamId: onClock });
});

// POST /api/draft/order — admin: set the real Smash Bros. elimination order. { order: [teamId,...] } (12 team ids, first eliminated first)
router.post('/order', requireAdmin, (req, res) => {
  const { order } = req.body;
  if (!Array.isArray(order) || order.length !== 12 || new Set(order).size !== 12) {
    return res.status(400).json({ error: 'order must be an array of 12 unique team ids' });
  }
  const state = db.prepare('SELECT * FROM draft_state WHERE id = 1').get();
  if (state.started) return res.status(409).json({ error: 'Draft already started — order is locked' });
  db.prepare('UPDATE draft_state SET draft_order = ? WHERE id = 1').run(JSON.stringify(order));
  res.json({ ok: true, order });
});

// POST /api/draft/pick — admin (commissioner runs the room): { teamId, playerId }
router.post('/pick', requireAdmin, (req, res) => {
  const { teamId, playerId } = req.body;
  const state = db.prepare('SELECT * FROM draft_state WHERE id = 1').get();
  if (!state.draft_order) return res.status(400).json({ error: 'Set the draft order first' });
  const order = JSON.parse(state.draft_order);
  const totalPicks = order.length * state.total_rounds;
  if (state.current_pick >= totalPicks) return res.status(409).json({ error: 'Draft is already complete' });

  const onClock = currentSlotTeamId(order, state.current_pick);
  if (Number(teamId) !== Number(onClock)) {
    return res.status(409).json({ error: `It's not that team's pick — team ${onClock} is on the clock` });
  }
  const player = db.prepare('SELECT * FROM players WHERE id = ?').get(playerId);
  if (!player) return res.status(404).json({ error: 'No such player' });
  if (player.drafted_by) return res.status(409).json({ error: 'Player already drafted' });

  db.prepare('UPDATE players SET drafted_by = ? WHERE id = ?').run(teamId, playerId);
  db.prepare('UPDATE draft_state SET current_pick = current_pick + 1, started = 1 WHERE id = 1').run();

  res.json({ ok: true, player, nextPick: state.current_pick + 1 });
});

// POST /api/draft/reset — admin: wipe the draft (keeps teams + players, un-drafts everyone)
router.post('/reset', requireAdmin, (req, res) => {
  db.prepare('UPDATE players SET drafted_by = NULL').run();
  db.prepare('UPDATE draft_state SET draft_order = NULL, current_pick = 0, started = 0 WHERE id = 1').run();
  res.json({ ok: true });
});

module.exports = router;
