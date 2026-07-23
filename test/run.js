'use strict';
/**
 * SessionLock — lightweight integration test suite
 * Run: node test/run.js
 * Requires the server to NOT be running (tests spin up their own instance).
 */

process.env.DB_PATH = '/tmp/sessionlock_test.db';
process.env.JWT_SECRET = 'test-secret';
process.env.PORT = '3099';

// Remove stale test db
const fs = require('fs');
if (fs.existsSync(process.env.DB_PATH)) fs.unlinkSync(process.env.DB_PATH);

const app = require('../server');

let passed = 0;
let failed = 0;
let token1, token2, projectId, sessionId, contributionId, attestationHash;

function assert(condition, label) {
  if (condition) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.error(`  ✗ ${label}`);
    failed++;
  }
}

async function req(path, opts = {}, authToken) {
  const t = authToken !== undefined ? authToken : token1;
  const r = await fetch(`http://localhost:3099/api${path}`, {
    headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) },
    ...opts,
  });
  return r.json();
}

async function run() {
  await new Promise(r => setTimeout(r, 300)); // let server start

  console.log('\n── Health ──────────────────────────');
  const health = await req('/health', {}, null);
  assert(health.ok === true, 'Health check returns ok');

  console.log('\n── User Registration ───────────────');
  const reg1 = await req('/users/register', { method: 'POST', body: JSON.stringify({ username: 'alice', display_name: 'Alice Chen', role: 'producer', password: 'secret123' }) }, null);
  assert(reg1.user && reg1.token, 'Alice registers successfully');
  token1 = reg1.token;

  const reg2 = await req('/users/register', { method: 'POST', body: JSON.stringify({ username: 'bob', display_name: 'Bob Marley Jr', role: 'artist', password: 'letmein' }) }, null);
  assert(reg2.user && reg2.token, 'Bob registers successfully');
  token2 = reg2.token;

  const dupReg = await req('/users/register', { method: 'POST', body: JSON.stringify({ username: 'alice', display_name: 'Dup', password: 'xxx' }) }, null);
  assert(dupReg.error, 'Duplicate username rejected with error');

  console.log('\n── Login ───────────────────────────');
  const login = await req('/users/login', { method: 'POST', body: JSON.stringify({ username: 'alice', password: 'secret123' }) }, null);
  assert(login.token, 'Alice logs in and receives token');

  const badLogin = await req('/users/login', { method: 'POST', body: JSON.stringify({ username: 'alice', password: 'wrong' }) }, null);
  assert(badLogin.error, 'Bad password rejected');

  console.log('\n── Projects ────────────────────────');
  const proj = await req('/projects', { method: 'POST', body: JSON.stringify({ title: 'Test Album', genre: 'Jazz' }) });
  assert(proj.project && proj.project.id, 'Alice creates a project');
  projectId = proj.project.id;

  const projects = await req('/projects');
  assert(projects.length >= 1 && projects[0].title === 'Test Album', 'Alice lists her projects');

  // Bob cannot access a project he's not a member of
  const forbidden = await req(`/projects/${projectId}`, {}, token2);
  assert(forbidden.error, 'Bob cannot access project he is not a member of');

  // Add Bob
  const bobUser = await req(`/users/${reg2.user.id}`, {}, null);
  const addMember = await req(`/projects/${projectId}/members`, { method: 'POST', body: JSON.stringify({ user_id: reg2.user.id, role: 'artist' }) });
  assert(addMember.message, 'Alice adds Bob to the project');

  // Now Bob can access
  const projDetail = await req(`/projects/${projectId}`, {}, token2);
  assert(projDetail.project && projDetail.project.id === projectId, 'Bob can now access project');

  console.log('\n── Sessions ────────────────────────');
  const sess = await req(`/projects/${projectId}/sessions`, { method: 'POST', body: JSON.stringify({ title: 'Session 1', description: 'Day one' }) });
  assert(sess.session && sess.session.genesis_hash, 'Alice creates a session with genesis hash');
  sessionId = sess.session.id;

  console.log('\n── Contributions ───────────────────');
  const c1 = await req(`/sessions/${sessionId}/contributions`, { method: 'POST', body: JSON.stringify({ contribution_type: 'lyrics', description: 'Wrote verse 1 — 16 bars about the journey' }) });
  assert(c1.contribution && c1.contribution.attestation_hash, 'Alice logs a lyrics contribution');
  attestationHash = c1.contribution.attestation_hash;

  const c2 = await req(`/sessions/${sessionId}/contributions`, { method: 'POST', body: JSON.stringify({ contribution_type: 'production', description: 'Added 808 bassline at 90 BPM' }) }, token2);
  assert(c2.contribution, 'Bob logs a production contribution');
  contributionId = c1.contribution.id;

  // Chain integrity: c2.prev_hash must equal c1.attestation_hash
  assert(c2.contribution.prev_hash === c1.contribution.attestation_hash, 'Provenance chain links contributions correctly');

  const badType = await req(`/sessions/${sessionId}/contributions`, { method: 'POST', body: JSON.stringify({ contribution_type: 'telekinesis', description: 'Moved the faders with my mind' }) });
  assert(badType.error, 'Invalid contribution_type rejected');

  console.log('\n── Attestations ────────────────────');
  const attest = await req(`/contributions/${contributionId}/attest`, { method: 'POST', body: JSON.stringify({ attestation_type: 'witness' }) }, token2);
  assert(attest.attestation && attest.attestation.id, 'Bob attests to Alice\'s contribution');

  const dupAttest = await req(`/contributions/${contributionId}/attest`, { method: 'POST', body: JSON.stringify({ attestation_type: 'witness' }) }, token2);
  assert(dupAttest.error, 'Duplicate attestation rejected');

  console.log('\n── Provenance ──────────────────────');
  const prov = await req(`/provenance/sessions/${sessionId}`);
  assert(prov.chain_verification.valid === true, 'Session provenance chain is valid');
  assert(prov.contributions.length === 2, 'Provenance returns all contributions');

  const projProv = await req(`/provenance/projects/${projectId}`);
  assert(projProv.chain_integrity === true, 'Full project provenance chain is intact');
  assert(projProv.total_contributions === 2, 'Project provenance counts contributions correctly');

  console.log('\n── Verify Hash (public) ────────────');
  const verify = await req(`/provenance/verify/${attestationHash}`, {}, null);
  assert(verify.valid === true, 'Public verify endpoint confirms valid hash');
  assert(verify.contribution.contributor === 'Alice Chen', 'Verify returns correct contributor name');

  const badVerify = await req('/provenance/verify/deadbeefdeadbeefdeadbeef0000000000000000000000000000000000000000', {}, null);
  assert(badVerify.valid === false && badVerify.error, 'Unknown hash returns valid=false with error');

  console.log('\n── Crypto utilities ────────────────');
  const { sha256, contributionDataHash, attestationHash: attHash, verifyContribution, verifyChain } = require('../src/crypto');
  const h = sha256('hello');
  assert(h === '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824', 'SHA-256 of "hello" is correct');

  const dh = contributionDataHash({ userId: 1, type: 'lyrics', description: 'test', timestamp: '2026-01-01T00:00:00.000Z' });
  const ph = 'genesis';
  const ah = attHash(dh, ph);
  const contribution = { data_hash: dh, prev_hash: ph, attestation_hash: ah };
  assert(verifyContribution(contribution), 'verifyContribution returns true for valid contribution');

  const tampered = { ...contribution, description: 'changed', attestation_hash: 'aabbcc' };
  assert(!verifyContribution(tampered), 'verifyContribution returns false for tampered contribution');

  console.log('\n── Close Session ───────────────────');
  const close = await req(`/sessions/${sessionId}/close`, { method: 'PATCH' });
  assert(close.ended_at, 'Alice closes the session');

  const closedContrib = await req(`/sessions/${sessionId}/contributions`, { method: 'POST', body: JSON.stringify({ contribution_type: 'vocals', description: 'Should be rejected' }) });
  assert(closedContrib.error && closedContrib.error.includes('closed'), 'Contributions blocked on closed session');

  // Final summary
  console.log(`\n────────────────────────────────────`);
  console.log(`Results: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(err => { console.error(err); process.exit(1); });
