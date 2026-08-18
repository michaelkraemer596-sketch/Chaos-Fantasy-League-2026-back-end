const express = require('express');
const db = require('../db');
const { requireAdmin } = require('../adminAuth');

const router = express.Router();

router.get('/', (req, res) => {
  res.json(db.prepare('SELECT * FROM rules').all());
});

// POST /api/rules/:key/toggle — admin: { enabled: true|false }
router.post('/:key/toggle', requireAdmin, (req, res) => {
  db.prepare('UPDATE rules SET enabled = ? WHERE key = ?').run(req.body.enabled ? 1 : 0, req.params.key);
  res.json(db.prepare('SELECT * FROM rules WHERE key = ?').get(req.params.key));
});

// GET /api/rules/shotgun-pile
router.get('/shotgun-pile', (req, res) => {
  res.json(db.prepare('SELECT * FROM shotgun_pile ORDER BY count DESC').all());
});

// POST /api/rules/shotgun-pile — { name, count }
router.post('/shotgun-pile', (req, res) => {
  const { name, count } = req.body;
  if (!name) return res.status(400).json({ error: 'name is required' });
  const existing = db.prepare('SELECT * FROM shotgun_pile WHERE name = ?').get(name);
  if (existing) {
    db.prepare('UPDATE shotgun_pile SET count = count + ? WHERE name = ?').run(count || 1, name);
  } else {
    db.prepare('INSERT INTO shotgun_pile (name, count) VALUES (?, ?)').run(name, count || 1);
  }
  res.json(db.prepare('SELECT * FROM shotgun_pile WHERE name = ?').get(name));
});

module.exports = router;
