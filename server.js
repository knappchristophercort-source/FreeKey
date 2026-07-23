'use strict';

const express = require('express');
const cors = require('cors');
const path = require('path');
const rateLimit = require('express-rate-limit');

const userRoutes = require('./src/routes/users');
const projectRoutes = require('./src/routes/projects');
const sessionRoutes = require('./src/routes/sessions');
const contributionRoutes = require('./src/routes/contributions');
const provenanceRoutes = require('./src/routes/provenance');

const app = express();
const PORT = process.env.PORT || 3000;

// ── Rate limiters ───────────────────────────────────────────────────────────
// Strict limit for auth endpoints (register / login) to prevent brute-force.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests — please try again later' },
});

// General API limit for all authenticated routes.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests — please try again later' },
});

// Permissive limit for the public verify endpoint (read-only, no auth).
const verifyLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests — please try again later' },
});

// ── Middleware ──────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── API Routes ──────────────────────────────────────────────────────────────
app.use('/api/users/register', authLimiter);
app.use('/api/users/login', authLimiter);
app.use('/api/provenance/verify', verifyLimiter);
app.use('/api/users', apiLimiter, userRoutes);
app.use('/api/projects', apiLimiter, projectRoutes);
app.use('/api/projects', apiLimiter, sessionRoutes);       // /api/projects/:id/sessions + tracks
app.use('/api/sessions', apiLimiter, sessionRoutes);        // /api/sessions/:id (GET + PATCH close)
app.use('/api/sessions', apiLimiter, contributionRoutes);   // /api/sessions/:id/contributions
app.use('/api/contributions', apiLimiter, contributionRoutes);
app.use('/api/provenance', apiLimiter, provenanceRoutes);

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
