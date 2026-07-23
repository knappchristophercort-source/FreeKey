'use strict';

const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../auth');
const { sessionGenesisHash } = require('../crypto');

const router = express.Router();

function assertMember(db, projectId, userId) {
  return db.prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?').get(projectId, userId);
}

// POST /api/projects/:projectId/sessions
router.post('/:projectId/sessions', requireAuth, (req, res) => {
  const db = getDb();
  const projectId = Number(req.params.projectId);

  if (!assertMember(db, projectId, req.user.id)) {
    return res.status(403).json({ error: 'Not a project member' });
  }
  const { title, description } = req.body;
  if (!title) return res.status(400).json({ error: 'title is required' });

  const startedAt = new Date().toISOString();
  // Insert first to get the id, then compute genesis hash using that id
  const stmt = db.prepare('INSERT INTO sessions (project_id, title, description, started_at, created_by, genesis_hash) VALUES (?, ?, ?, ?, ?, ?)');
  // Temporary genesis hash — will be updated immediately after insert
  const tempHash = 'pending';
  const result = stmt.run(projectId, title, description || null, startedAt, req.user.id, tempHash);
  const sessionId = result.lastInsertRowid;

  const genesis = sessionGenesisHash({ projectId, sessionId, title, startedAt, createdBy: req.user.id });
  db.prepare('UPDATE sessions SET genesis_hash = ? WHERE id = ?').run(genesis, sessionId);

  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId);
  return res.status(201).json({ message: 'Session created', session });
});

// GET /api/projects/:projectId/sessions
router.get('/:projectId/sessions', requireAuth, (req, res) => {
  const db = getDb();
  const projectId = Number(req.params.projectId);
  if (!assertMember(db, projectId, req.user.id)) {
    return res.status(403).json({ error: 'Not a project member' });
  }
  const sessions = db.prepare(`
    SELECT s.*, u.display_name AS created_by_name
    FROM sessions s
    JOIN users u ON u.id = s.created_by
    WHERE s.project_id = ?
    ORDER BY s.started_at DESC
  `).all(projectId);
  return res.json(sessions);
});

// GET /api/sessions/:id
router.get('/:id', requireAuth, (req, res) => {
  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(Number(req.params.id));
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (!assertMember(db, session.project_id, req.user.id)) {
    return res.status(403).json({ error: 'Not a project member' });
  }
  const contributions = db.prepare(`
    SELECT c.*, u.display_name AS contributor_name, u.username, u.role AS user_role
    FROM contributions c
    JOIN users u ON u.id = c.user_id
    WHERE c.session_id = ?
    ORDER BY c.id ASC
  `).all(session.id);
  return res.json({ session, contributions });
});

// PATCH /api/sessions/:id/close
router.patch('/:id/close', requireAuth, (req, res) => {
  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(Number(req.params.id));
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (session.created_by !== req.user.id) return res.status(403).json({ error: 'Only the session creator can close it' });
  if (session.ended_at) return res.status(400).json({ error: 'Session already closed' });

  const endedAt = new Date().toISOString();
  db.prepare('UPDATE sessions SET ended_at = ? WHERE id = ?').run(endedAt, session.id);
  return res.json({ message: 'Session closed', ended_at: endedAt });
});

// POST /api/projects/:projectId/tracks
router.post('/:projectId/tracks', requireAuth, (req, res) => {
  const db = getDb();
  const projectId = Number(req.params.projectId);
  if (!assertMember(db, projectId, req.user.id)) {
    return res.status(403).json({ error: 'Not a project member' });
  }
  const { title, description, session_id } = req.body;
  if (!title) return res.status(400).json({ error: 'title is required' });

  const stmt = db.prepare('INSERT INTO tracks (project_id, session_id, title, description, created_by) VALUES (?, ?, ?, ?, ?)');
  const result = stmt.run(projectId, session_id || null, title, description || null, req.user.id);
  const track = db.prepare('SELECT * FROM tracks WHERE id = ?').get(result.lastInsertRowid);
  return res.status(201).json({ message: 'Track created', track });
});

module.exports = router;
