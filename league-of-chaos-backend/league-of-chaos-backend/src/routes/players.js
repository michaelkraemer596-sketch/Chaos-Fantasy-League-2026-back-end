const express = require('express');
const db = require('../db');

const router = express.Router();

// GET /api/players?pos=RB&search=jones&freeAgentsOnly=true
router.get('/', (req, res) => {
  const { pos, search, freeAgentsOnly } = req.query;
  let sql = 'SELECT * FROM players WHERE 1=1';
  const params = [];
  if (pos) { sql += ' AND pos = ?'; params.push(pos); }
  if (search) { sql += ' AND name LIKE ?'; params.push(`%${search}%`); }
  if (freeAgentsOnly === 'true') { sql += ' AND drafted_by IS NULL'; }
  sql += ' ORDER BY name';
  res.json(db.prepare(sql).all(...params));
});

module.exports = router;
