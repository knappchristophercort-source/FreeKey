'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db');
const { signToken, requireAuth } = require('../auth');

const router = express.Router();

// POST /api/users/register
router.post('/register', async (req, res) => {
  const { username, display_name, email, role, password } = req.body;
  if (!username || !display_name || !password) {
    return res.status(400).json({ error: 'username, display_name, and password are required' });
  }

  const validRoles = ['artist', 'producer', 'engineer', 'songwriter', 'mixer', 'master_engineer', 'session_musician', 'manager', 'other'];
  const userRole = role && validRoles.includes(role) ? role : 'artist';

  const passwordHash = await bcrypt.hash(password, 12);
  const db = getDb();
  try {
    const stmt = db.prepare(
      'INSERT INTO users (username, display_name, email, role, password_hash) VALUES (?, ?, ?, ?, ?)'
    );
    const result = stmt.run(username, display_name, email || null, userRole, passwordHash);
    const user = db.prepare('SELECT id, username, display_name, email, role, created_at FROM users WHERE id = ?').get(result.lastInsertRowid);
    const token = signToken({ id: user.id, username: user.username, role: user.role });
    return res.status(201).json({ message: 'User registered', user, token });
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(409).json({ error: 'username or email already taken' });
    }
    throw err;
  }
});

// POST /api/users/login
router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'username and password are required' });
  }
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const token = signToken({ id: user.id, username: user.username, role: user.role });
  const { password_hash, ...safeUser } = user;
  return res.json({ message: 'Logged in', user: safeUser, token });
});

// GET /api/users/me
router.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT id, username, display_name, email, role, created_at FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  return res.json(user);
});

// GET /api/users/:id
router.get('/:id', (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT id, username, display_name, role, created_at FROM users WHERE id = ?').get(Number(req.params.id));
  if (!user) return res.status(404).json({ error: 'User not found' });
  return res.json(user);
});

module.exports = router;
