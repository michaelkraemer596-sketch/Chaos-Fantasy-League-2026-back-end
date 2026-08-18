require('dotenv').config();
const express = require('express');
const cors = require('cors');

require('./db'); // ensures schema + seed rows exist before anything else runs
const { startScheduler } = require('./scheduler');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ ok: true, service: 'league-of-chaos-backend' }));

app.use('/api/teams', require('./routes/teams'));
app.use('/api/players', require('./routes/players'));
app.use('/api/draft', require('./routes/draft'));
app.use('/api/stats', require('./routes/stats'));
app.use('/api/rules', require('./routes/rules'));

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`League of Chaos backend listening on http://localhost:${PORT}`);
  startScheduler();
});
