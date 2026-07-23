# SessionLock 🎚️

**Music industry attestation and provenance platform** — a virtual multi-user studio where every contribution is cryptographically chained, timestamped, and witnessable.

SessionLock answers the questions that matter most in collaborative music production:
> *Who wrote that hook? Who produced the beat? Who mixed the final master — and exactly when?*

---

## How It Works

Every contribution logged to a session is linked into an **immutable hash chain**:

```
Session Genesis Hash
       │
       ▼
Contribution 1 ──► data_hash = SHA256(user | type | description | timestamp)
                   attestation_hash = SHA256(data_hash | genesis_hash)
       │
       ▼
Contribution 2 ──► data_hash = SHA256(...)
                   attestation_hash = SHA256(data_hash | prev_attestation_hash)
       │
       ▼
      ...
```

Any party can independently verify the entire chain using only the public API — no blockchain or third-party required.

---

## Quick Start

### Prerequisites
- Node.js v18+

### Setup

```bash
git clone https://github.com/knappchristophercort-source/FreeKey.git
cd FreeKey
npm install
npm start
```

Open **http://localhost:3000** — the full web UI is served there.

### Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `JWT_SECRET` | `sessionlock-dev-secret-change-in-production` | **Change this in production** |
| `DB_PATH` | `data/sessionlock.db` | SQLite database path |

---

## API Reference

All `/api/*` routes (except health and verify) require an `Authorization` header with a JWT token in the format `Authorization: ******`.

### Auth

```
POST /api/users/register   { username, display_name, role, email?, password }
POST /api/users/login      { username, password }
GET  /api/users/me
GET  /api/users/:id
```

**Roles:** `artist` · `producer` · `songwriter` · `engineer` · `mixer` · `master_engineer` · `session_musician` · `manager` · `other`

### Projects

```
POST  /api/projects              { title, description?, genre? }
GET   /api/projects              → your projects
GET   /api/projects/:id          → project + members + sessions + tracks
PATCH /api/projects/:id          { title?, description?, genre?, status? }
POST  /api/projects/:id/members  { user_id, role }
```

### Sessions

```
POST  /api/projects/:projectId/sessions   { title, description? }
GET   /api/projects/:projectId/sessions
GET   /api/sessions/:id                   → session + contributions
PATCH /api/sessions/:id/close             → seal the session (no new contributions)
```

### Tracks

```
POST /api/projects/:projectId/tracks  { title, description?, session_id? }
```

### Contributions

```
POST /api/sessions/:sessionId/contributions   { contribution_type, description, track_id? }
GET  /api/sessions/:sessionId/contributions
GET  /api/contributions/:id                   → contribution + attestations
POST /api/contributions/:id/attest            { attestation_type? }  ← witness a contribution
```

**Contribution types:** `lyrics` · `melody` · `harmony` · `chord_progression` · `arrangement` · `production` · `beat` · `bass` · `guitar` · `keyboards` · `strings` · `brass` · `percussion` · `vocals` · `backing_vocals` · `mixing` · `mastering` · `sound_design` · `sampling` · `editing` · `composition` · `other`

**Attestation types:** `witness` · `co_author` · `verify`

### Provenance

```
GET /api/provenance/projects/:id               → full project chain + integrity flag
GET /api/provenance/sessions/:id               → session chain + verification
GET /api/provenance/verify/:attestationHash    → public — verify any hash (no auth required)
GET /api/provenance/users/:userId/contributions
```

### Health

```
GET /api/health  → { ok: true, service: "SessionLock API", date: "..." }
```

---

## Example Workflow

```bash
# 1. Register
curl -s -X POST http://localhost:3000/api/users/register \
  -H 'Content-Type: application/json' \
  -d '{"username":"alice","display_name":"Alice Chen","role":"producer","password":"secret"}'

# → { "token": "eyJ..." }

# 2. Create a project
curl -s -X POST http://localhost:3000/api/projects \
  -H 'Authorization: ******' \
  -H 'Content-Type: application/json' \
  -d '{"title":"Debut EP","genre":"R&B"}'

# 3. Start a session
curl -s -X POST http://localhost:3000/api/projects/1/sessions \
  -H 'Authorization: ******' \
  -H 'Content-Type: application/json' \
  -d '{"title":"Studio Day 1"}'

# 4. Log a contribution
curl -s -X POST http://localhost:3000/api/sessions/1/contributions \
  -H 'Authorization: ******' \
  -H 'Content-Type: application/json' \
  -d '{"contribution_type":"lyrics","description":"Wrote the chorus — 8 bars, key of C minor"}'

# → { "contribution": { "attestation_hash": "a3f1c2..." } }

# 5. Anyone can verify the hash (no login needed)
curl -s http://localhost:3000/api/provenance/verify/a3f1c2...

# → { "valid": true, "contribution": { "contributor": "Alice Chen", ... } }
```

---

## Project Structure

```
sessionlock/
├── server.js              # Express app + route wiring
├── package.json
├── .gitignore
├── public/
│   └── index.html         # Full SPA web UI (dark theme)
├── src/
│   ├── db.js              # SQLite schema + connection
│   ├── auth.js            # JWT sign/verify middleware
│   ├── crypto.js          # Hash chain utilities
│   └── routes/
│       ├── users.js       # Auth endpoints
│       ├── projects.js    # Project + membership management
│       ├── sessions.js    # Session + track management
│       ├── contributions.js  # Contribution logging + attestation
│       └── provenance.js  # Chain queries + public verify
├── data/
│   └── sessionlock.db     # SQLite database (git-ignored)
└── test/
    └── run.js             # 30-assertion integration test suite
```

---

## Running Tests

```bash
npm test
```

The test suite spins up an isolated server with a temporary in-memory database and verifies the full lifecycle: registration → project → session → contributions → attestation → provenance verification → chain integrity.

---

## Roadmap

- [ ] S3/IPFS attachment upload per contribution (audio stems, MIDI, PDFs)
- [ ] Export provenance report as signed PDF / JSON-LD
- [ ] ISRC / ISWC metadata fields
- [ ] WebSocket live-session collaboration feed
- [ ] Public project pages (opt-in transparency)
- [ ] Rate limiting & audit log

---

## License

MIT
