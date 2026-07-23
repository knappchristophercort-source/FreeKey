'use strict';

const express = require('express');
const { getDb } = require('../db');
const { requireAuth, optionalAuth } = require('../auth');
const { verifyChain } = require('../crypto');

const router = express.Router();

/**
 * GET /api/provenance/projects/:projectId
 * Full provenance chain for a project — all sessions, all contributions,
 * all attestations, verified.
 */
router.get('/projects/:projectId', requireAuth, (req, res) => {
  const db = getDb();
  const projectId = Number(req.params.projectId);
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId);
  if (!project) return res.status(404).json({ error: 'Project not found' });

  const membership = db.prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?').get(projectId, req.user.id);
  if (!membership) return res.status(403).json({ error: 'Not a project member' });

  const sessions = db.prepare('SELECT * FROM sessions WHERE project_id = ? ORDER BY started_at ASC').all(projectId);
  const members = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.role AS user_role, pm.role AS project_role
    FROM project_members pm JOIN users u ON u.id = pm.user_id
    WHERE pm.project_id = ?
  `).all(projectId);
  const tracks = db.prepare('SELECT * FROM tracks WHERE project_id = ? ORDER BY created_at ASC').all(projectId);

  const sessionChains = sessions.map((session) => {
    const contributions = db.prepare(`
      SELECT c.*, u.display_name AS contributor_name, u.username
      FROM contributions c
      JOIN users u ON u.id = c.user_id
      WHERE c.session_id = ? ORDER BY c.id ASC
    `).all(session.id);

    const attestationMap = {};
    contributions.forEach((c) => {
      attestationMap[c.id] = db.prepare(`
        SELECT a.*, u.display_name AS witness_name, u.username AS witness_username
        FROM attestations a JOIN users u ON u.id = a.attested_by
        WHERE a.contribution_id = ? ORDER BY a.attested_at ASC
      `).all(c.id);
    });

    const chainVerification = verifyChain(contributions);
    return { session, contributions, attestations: attestationMap, chain_verification: chainVerification };
  });

  return res.json({
    project,
    members,
    tracks,
    session_chains: sessionChains,
    total_contributions: sessionChains.reduce((sum, s) => sum + s.contributions.length, 0),
    chain_integrity: sessionChains.every((s) => s.chain_verification.valid),
  });
});

/**
 * GET /api/provenance/sessions/:sessionId
 * Provenance chain for a single session.
 */
router.get('/sessions/:sessionId', requireAuth, (req, res) => {
  const db = getDb();
  const sessionId = Number(req.params.sessionId);
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId);
  if (!session) return res.status(404).json({ error: 'Session not found' });

  const membership = db.prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?').get(session.project_id, req.user.id);
  if (!membership) return res.status(403).json({ error: 'Not a project member' });

  const contributions = db.prepare(`
    SELECT c.*, u.display_name AS contributor_name, u.username
    FROM contributions c JOIN users u ON u.id = c.user_id
    WHERE c.session_id = ? ORDER BY c.id ASC
  `).all(sessionId);

  const chainVerification = verifyChain(contributions);

  const enriched = contributions.map((c) => ({
    ...c,
    attestations: db.prepare(`
      SELECT a.*, u.display_name AS witness_name, u.username AS witness_username
      FROM attestations a JOIN users u ON u.id = a.attested_by
      WHERE a.contribution_id = ? ORDER BY a.attested_at ASC
    `).all(c.id),
  }));

  return res.json({ session, contributions: enriched, chain_verification: chainVerification });
});

/**
 * GET /api/provenance/verify/:attestationHash
 * Public endpoint — verify a specific attestation hash against the stored record.
 */
router.get('/verify/:attestationHash', optionalAuth, (req, res) => {
  const db = getDb();
  const { attestationHash } = req.params;
  const contribution = db.prepare(`
    SELECT c.*, u.display_name AS contributor_name, u.username,
           s.title AS session_title, s.project_id,
           p.title AS project_title
    FROM contributions c
    JOIN users u ON u.id = c.user_id
    JOIN sessions s ON s.id = c.session_id
    JOIN projects p ON p.id = s.project_id
    WHERE c.attestation_hash = ?
  `).get(attestationHash);

  if (!contribution) {
    return res.status(404).json({ error: 'Attestation hash not found', valid: false });
  }

  const { verifyContribution } = require('../crypto');
  const valid = verifyContribution(contribution);
  const attestations = db.prepare(`
    SELECT a.attested_at, a.attestation_type, u.display_name AS witness_name, u.username
    FROM attestations a JOIN users u ON u.id = a.attested_by
    WHERE a.contribution_id = ? ORDER BY a.attested_at ASC
  `).all(contribution.id);

  return res.json({
    valid,
    contribution: {
      id: contribution.id,
      contributor: contribution.contributor_name,
      username: contribution.username,
      contribution_type: contribution.contribution_type,
      description: contribution.description,
      timestamp: contribution.timestamp,
      attestation_hash: contribution.attestation_hash,
      project: contribution.project_title,
      session: contribution.session_title,
    },
    witnesses: attestations,
  });
});

/**
 * GET /api/provenance/users/:userId/contributions
 * All contributions by a user (across all their projects).
 */
router.get('/users/:userId/contributions', requireAuth, (req, res) => {
  const db = getDb();
  const targetUserId = Number(req.params.userId);

  // Requester must share at least one project with the target user
  const sharedProject = db.prepare(`
    SELECT pm1.project_id FROM project_members pm1
    JOIN project_members pm2 ON pm1.project_id = pm2.project_id
    WHERE pm1.user_id = ? AND pm2.user_id = ?
    LIMIT 1
  `).get(req.user.id, targetUserId);

  if (!sharedProject && req.user.id !== targetUserId) {
    return res.status(403).json({ error: 'No shared project with this user' });
  }

  const contributions = db.prepare(`
    SELECT c.*, s.title AS session_title, p.title AS project_title, p.id AS project_id
    FROM contributions c
    JOIN sessions s ON s.id = c.session_id
    JOIN projects p ON p.id = s.project_id
    WHERE c.user_id = ?
    ORDER BY c.timestamp DESC
  `).all(targetUserId);

  const user = db.prepare('SELECT id, username, display_name, role FROM users WHERE id = ?').get(targetUserId);
  return res.json({ user, contributions, total: contributions.length });
});

module.exports = router;
