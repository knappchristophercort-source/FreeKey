'use strict';

const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../auth');

const router = express.Router();

// POST /api/projects
router.post('/', requireAuth, (req, res) => {
  const { title, description, genre } = req.body;
  if (!title) return res.status(400).json({ error: 'title is required' });

  const db = getDb();
  const stmt = db.prepare('INSERT INTO projects (title, description, genre, owner_id) VALUES (?, ?, ?, ?)');
  const result = stmt.run(title, description || null, genre || null, req.user.id);
  // Auto-add owner as first member
  db.prepare('INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, ?)').run(result.lastInsertRowid, req.user.id, 'owner');
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(result.lastInsertRowid);
  return res.status(201).json({ message: 'Project created', project });
});

// GET /api/projects
router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  // Return projects where the authenticated user is a member
  const projects = db.prepare(`
    SELECT p.*, u.display_name AS owner_name, pm.role AS my_role
    FROM projects p
    JOIN users u ON u.id = p.owner_id
    JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = ?
    ORDER BY p.created_at DESC
  `).all(req.user.id);
  return res.json(projects);
});

// GET /api/projects/:id
router.get('/:id', requireAuth, (req, res) => {
  const db = getDb();
  const projectId = Number(req.params.id);
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  // Check membership
  const membership = db.prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?').get(projectId, req.user.id);
  if (!membership && project.owner_id !== req.user.id) {
    return res.status(403).json({ error: 'Not a project member' });
  }

  const members = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.role AS user_role, pm.role AS project_role, pm.added_at
    FROM project_members pm
    JOIN users u ON u.id = pm.user_id
    WHERE pm.project_id = ?
  `).all(projectId);

  const sessions = db.prepare('SELECT * FROM sessions WHERE project_id = ? ORDER BY started_at DESC').all(projectId);
  const tracks = db.prepare('SELECT * FROM tracks WHERE project_id = ? ORDER BY created_at DESC').all(projectId);

  return res.json({ project, members, sessions, tracks });
});

// POST /api/projects/:id/members
router.post('/:id/members', requireAuth, (req, res) => {
  const db = getDb();
  const projectId = Number(req.params.id);
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (project.owner_id !== req.user.id) {
    return res.status(403).json({ error: 'Only the project owner can add members' });
  }

  const { user_id, role } = req.body;
  if (!user_id || !role) return res.status(400).json({ error: 'user_id and role are required' });

  const target = db.prepare('SELECT id, username FROM users WHERE id = ?').get(Number(user_id));
  if (!target) return res.status(404).json({ error: 'User not found' });

  try {
    db.prepare('INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, ?)').run(projectId, target.id, role);
    return res.status(201).json({ message: `${target.username} added to project as ${role}` });
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(409).json({ error: 'User is already a member' });
    }
    throw err;
  }
});

// PATCH /api/projects/:id
router.patch('/:id', requireAuth, (req, res) => {
  const db = getDb();
  const projectId = Number(req.params.id);
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  if (project.owner_id !== req.user.id) return res.status(403).json({ error: 'Only owner can update project' });

  const { title, description, genre, status } = req.body;
  const validStatuses = ['active', 'completed', 'archived'];
  const newTitle = title || project.title;
  const newDesc = description !== undefined ? description : project.description;
  const newGenre = genre !== undefined ? genre : project.genre;
  const newStatus = status && validStatuses.includes(status) ? status : project.status;

  db.prepare('UPDATE projects SET title=?, description=?, genre=?, status=? WHERE id=?').run(newTitle, newDesc, newGenre, newStatus, projectId);
  return res.json({ message: 'Project updated', project: db.prepare('SELECT * FROM projects WHERE id=?').get(projectId) });
});

module.exports = router;
