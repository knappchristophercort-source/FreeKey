'use strict';

const express = require('express');
const cors = require('cors');
const path = require('path');

const userRoutes = require('./src/routes/users');
const projectRoutes = require('./src/routes/projects');
const sessionRoutes = require('./src/routes/sessions');
const contributionRoutes = require('./src/routes/contributions');
const provenanceRoutes = require('./src/routes/provenance');

const app = express();
const PORT = process.env.PORT || 3000;

// ── Middleware ──────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── API Routes ──────────────────────────────────────────────────────────────
app.use('/api/users', userRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/projects', sessionRoutes);       // /api/projects/:id/sessions + tracks
app.use('/api/sessions', sessionRoutes);        // /api/sessions/:id (GET + PATCH close)
app.use('/api/sessions', contributionRoutes);   // /api/sessions/:id/contributions
app.use('/api/contributions', contributionRoutes);
app.use('/api/provenance', provenanceRoutes);

// ── Health check ────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'SessionLock API', date: new Date().toISOString() });
});

// ── 404 catch-all ───────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// ── Global error handler ────────────────────────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

// ── Start ───────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`SessionLock API running on http://localhost:${PORT}`);
});

module.exports = app;
