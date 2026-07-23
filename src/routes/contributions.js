'use strict';

const express = require('express');
const { getDb } = require('../db');
const { requireAuth } = require('../auth');
const { contributionDataHash, attestationHash, witnessSignature } = require('../crypto');

const router = express.Router();

const CONTRIBUTION_TYPES = [
  'lyrics',
  'melody',
  'harmony',
  'chord_progression',
  'arrangement',
  'production',
  'beat',
  'bass',
  'guitar',
  'keyboards',
  'strings',
  'brass',
  'percussion',
  'vocals',
  'backing_vocals',
  'mixing',
  'mastering',
  'sound_design',
  'sampling',
  'editing',
  'composition',
  'other',
];

// POST /api/sessions/:sessionId/contributions
router.post('/:sessionId/contributions', requireAuth, (req, res) => {
  const db = getDb();
  const sessionId = Number(req.params.sessionId);
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (session.ended_at) return res.status(400).json({ error: 'Session is closed — no new contributions allowed' });

  const membership = db.prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?').get(session.project_id, req.user.id);
  if (!membership) return res.status(403).json({ error: 'Not a project member' });

  const { contribution_type, description, track_id } = req.body;
  if (!contribution_type || !description) {
    return res.status(400).json({ error: 'contribution_type and description are required' });
  }
  if (!CONTRIBUTION_TYPES.includes(contribution_type)) {
    return res.status(400).json({ error: `contribution_type must be one of: ${CONTRIBUTION_TYPES.join(', ')}` });
  }
  if (track_id) {
    const track = db.prepare('SELECT id FROM tracks WHERE id = ? AND project_id = ?').get(Number(track_id), session.project_id);
    if (!track) return res.status(404).json({ error: 'Track not found in this project' });
  }

  const timestamp = new Date().toISOString();
  const dataHash = contributionDataHash({ userId: req.user.id, type: contribution_type, description, timestamp });

  // Get the last contribution in this session to form the chain
  const lastContrib = db.prepare('SELECT attestation_hash FROM contributions WHERE session_id = ? ORDER BY id DESC LIMIT 1').get(sessionId);
  const prevHash = lastContrib ? lastContrib.attestation_hash : session.genesis_hash;
  const attHash = attestationHash(dataHash, prevHash);

  const stmt = db.prepare(`
    INSERT INTO contributions (session_id, track_id, user_id, contribution_type, description, timestamp, data_hash, prev_hash, attestation_hash)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    sessionId,
    track_id ? Number(track_id) : null,
    req.user.id,
    contribution_type,
    description,
    timestamp,
    dataHash,
    prevHash,
    attHash
  );

  const contribution = db.prepare('SELECT * FROM contributions WHERE id = ?').get(result.lastInsertRowid);
  return res.status(201).json({ message: 'Contribution recorded', contribution });
});

// GET /api/sessions/:sessionId/contributions
router.get('/:sessionId/contributions', requireAuth, (req, res) => {
  const db = getDb();
  const sessionId = Number(req.params.sessionId);
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId);
  if (!session) return res.status(404).json({ error: 'Session not found' });

  const membership = db.prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?').get(session.project_id, req.user.id);
  if (!membership) return res.status(403).json({ error: 'Not a project member' });

  const contributions = db.prepare(`
    SELECT c.*, u.display_name AS contributor_name, u.username, u.role AS user_role
    FROM contributions c
    JOIN users u ON u.id = c.user_id
    WHERE c.session_id = ?
    ORDER BY c.id ASC
  `).all(sessionId);
  return res.json(contributions);
});

// GET /api/contributions/:id
router.get('/:id', requireAuth, (req, res) => {
  const db = getDb();
  const contribution = db.prepare(`
    SELECT c.*, u.display_name AS contributor_name, u.username, u.role AS user_role
    FROM contributions c
    JOIN users u ON u.id = c.user_id
    WHERE c.id = ?
  `).get(Number(req.params.id));
  if (!contribution) return res.status(404).json({ error: 'Contribution not found' });

  const session = db.prepare('SELECT project_id FROM sessions WHERE id = ?').get(contribution.session_id);
  const membership = db.prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?').get(session.project_id, req.user.id);
  if (!membership) return res.status(403).json({ error: 'Not a project member' });

  const attestations = db.prepare(`
    SELECT a.*, u.display_name AS witness_name, u.username AS witness_username
    FROM attestations a
    JOIN users u ON u.id = a.attested_by
    WHERE a.contribution_id = ?
    ORDER BY a.attested_at ASC
  `).all(contribution.id);

  return res.json({ contribution, attestations });
});

// POST /api/contributions/:id/attest
// Any project member can attest to (witness) another member's contribution.
router.post('/:id/attest', requireAuth, async (req, res) => {
  const db = getDb();
  const contributionId = Number(req.params.id);
  const contribution = db.prepare('SELECT * FROM contributions WHERE id = ?').get(contributionId);
  if (!contribution) return res.status(404).json({ error: 'Contribution not found' });

  const session = db.prepare('SELECT project_id FROM sessions WHERE id = ?').get(contribution.session_id);
  const membership = db.prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?').get(session.project_id, req.user.id);
  if (!membership) return res.status(403).json({ error: 'Not a project member' });

  const { attestation_type } = req.body;
  const validTypes = ['witness', 'co_author', 'verify'];
  const attType = attestation_type && validTypes.includes(attestation_type) ? attestation_type : 'witness';

  const attestedAt = new Date().toISOString();
  // Use the attesting user's hashed password as HMAC secret (never transmitted, deterministic)
  const userRow = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  const sig = witnessSignature({
    attestedBy: req.user.id,
    contributionAttestationHash: contribution.attestation_hash,
    attestedAt,
    secret: userRow.password_hash,
  });

  try {
    const result = db.prepare('INSERT INTO attestations (contribution_id, attested_by, attested_at, attestation_type, signature) VALUES (?, ?, ?, ?, ?)').run(contributionId, req.user.id, attestedAt, attType, sig);
    const attestation = db.prepare('SELECT * FROM attestations WHERE id = ?').get(result.lastInsertRowid);
    return res.status(201).json({ message: 'Attestation recorded', attestation });
  } catch (err) {
    if (err.message.includes('UNIQUE')) {
      return res.status(409).json({ error: 'You have already attested to this contribution' });
    }
    throw err;
  }
});

module.exports = router;
