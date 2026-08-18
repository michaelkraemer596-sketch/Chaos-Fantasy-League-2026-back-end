// Simple shared-token auth for write endpoints. Send header:
//   Authorization: Bearer <ADMIN_TOKEN>
function requireAdmin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!process.env.ADMIN_TOKEN || token !== process.env.ADMIN_TOKEN) {
    return res.status(401).json({ error: 'Missing or invalid admin token.' });
  }
  next();
}
module.exports = { requireAdmin };
