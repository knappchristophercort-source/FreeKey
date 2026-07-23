'use strict';

const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'sessionlock.db');

let _db = null;

function getDb() {
  if (!_db) {
    _db = new Database(DB_PATH);
    _db.pragma('journal_mode = WAL');
    _db.pragma('foreign_keys = ON');
    initSchema(_db);
  }
  return _db;
}

function initSchema(db) {
  db.exec(`
    -- -------------------------------------------------------
    -- Users / identity
    -- -------------------------------------------------------
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      username      TEXT    UNIQUE NOT NULL,
      display_name  TEXT    NOT NULL,
      email         TEXT    UNIQUE,
      role          TEXT    NOT NULL DEFAULT 'artist',
      password_hash TEXT    NOT NULL,
      created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    -- -------------------------------------------------------
    -- Projects (albums, EPs, singles, film scores …)
    -- -------------------------------------------------------
    CREATE TABLE IF NOT EXISTS projects (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      title       TEXT    NOT NULL,
      description TEXT,
      genre       TEXT,
      owner_id    INTEGER NOT NULL REFERENCES users(id),
      status      TEXT    NOT NULL DEFAULT 'active',
      created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    -- -------------------------------------------------------
    -- Project membership / roles
    -- -------------------------------------------------------
    CREATE TABLE IF NOT EXISTS project_members (
      project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id     INTEGER NOT NULL REFERENCES users(id),
      role        TEXT    NOT NULL,
      added_at    TEXT    NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (project_id, user_id)
    );

    -- -------------------------------------------------------
    -- Studio sessions (time-bounded work blocks)
    -- -------------------------------------------------------
    CREATE TABLE IF NOT EXISTS sessions (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id     INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      title          TEXT    NOT NULL,
      description    TEXT,
      started_at     TEXT    NOT NULL DEFAULT (datetime('now')),
      ended_at       TEXT,
      created_by     INTEGER NOT NULL REFERENCES users(id),
      genesis_hash   TEXT    NOT NULL
    );

    -- -------------------------------------------------------
    -- Tracks within a project
    -- -------------------------------------------------------
    CREATE TABLE IF NOT EXISTS tracks (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      session_id  INTEGER REFERENCES sessions(id),
      title       TEXT    NOT NULL,
      description TEXT,
      created_by  INTEGER NOT NULL REFERENCES users(id),
      created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    -- -------------------------------------------------------
    -- Contributions — the core provenance record
    -- -------------------------------------------------------
    CREATE TABLE IF NOT EXISTS contributions (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id          INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      track_id            INTEGER REFERENCES tracks(id),
      user_id             INTEGER NOT NULL REFERENCES users(id),
      contribution_type   TEXT    NOT NULL,
      description         TEXT    NOT NULL,
      timestamp           TEXT    NOT NULL DEFAULT (datetime('now')),
      data_hash           TEXT    NOT NULL,
      prev_hash           TEXT    NOT NULL,
      attestation_hash    TEXT    NOT NULL UNIQUE
    );

    -- -------------------------------------------------------
    -- Attestations — peers witnessing / co-signing contributions
    -- -------------------------------------------------------
    CREATE TABLE IF NOT EXISTS attestations (
      id                   INTEGER PRIMARY KEY AUTOINCREMENT,
      contribution_id      INTEGER NOT NULL REFERENCES contributions(id) ON DELETE CASCADE,
      attested_by          INTEGER NOT NULL REFERENCES users(id),
      attested_at          TEXT    NOT NULL DEFAULT (datetime('now')),
      attestation_type     TEXT    NOT NULL DEFAULT 'witness',
      signature            TEXT    NOT NULL,
      UNIQUE(contribution_id, attested_by)
    );

    -- -------------------------------------------------------
    -- Indexes
    -- -------------------------------------------------------
    CREATE INDEX IF NOT EXISTS idx_contributions_session  ON contributions(session_id);
    CREATE INDEX IF NOT EXISTS idx_contributions_user     ON contributions(user_id);
    CREATE INDEX IF NOT EXISTS idx_attestations_contrib   ON attestations(contribution_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_project       ON sessions(project_id);
    CREATE INDEX IF NOT EXISTS idx_tracks_project         ON tracks(project_id);
  `);
}

module.exports = { getDb };
