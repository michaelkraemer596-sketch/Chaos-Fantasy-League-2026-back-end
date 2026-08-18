const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../adminAuth');

const router = express.Router();

// GET /api/teams — all 12 tickets, claimed or not
router.get('/', (req, res) => {
  const teams = db.prepare('SELECT * FROM teams ORDER BY slot').all();
  res.json(teams);
});

// GET /api/teams/:id/roster — a team's drafted players
router.get('/:id/roster', (req, res) => {
  const players = db.prepare('SELECT * FROM players WHERE drafted_by = ?').all(req.params.id);
  res.json(players);
});

// POST /api/teams/:slot/claim — sign up for a ticket. { name, manager, color, motto }
router.post('/:slot/claim', (req, res) => {
  const { name, manager, color, motto } = req.body;
  if (!name || !manager) return res.status(400).json({ error: 'name and manager are required' });
  const team = db.prepare('SELECT * FROM teams WHERE slot = ?').get(req.params.slot);
  if (!team) return res.status(404).json({ error: 'No such ticket slot' });
  if (team.claimed) return res.status(409).json({ error: 'That ticket is already claimed' });
  db.prepare('UPDATE teams SET name=?, manager=?, color=?, motto=?, claimed=1 WHERE slot=?')
    .run(name, manager, color || '#c0392b', motto || '', req.params.slot);
  res.json(db.prepare('SELECT * FROM teams WHERE slot = ?').get(req.params.slot));
});

// DELETE /api/teams/:slot/claim — admin: free up a ticket (e.g. someone drops out)
router.delete('/:slot/claim', requireAdmin, (req, res) => {
  db.prepare('UPDATE teams SET name=NULL, manager=NULL, color=NULL, motto=NULL, claimed=0 WHERE slot=?').run(req.params.slot);
  res.json({ ok: true });
});

module.exports = router;
