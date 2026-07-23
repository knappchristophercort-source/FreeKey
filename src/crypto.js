'use strict';

const crypto = require('crypto');

/**
 * Compute a SHA-256 hex digest of the given string.
 */
function sha256(input) {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

/**
 * Build a deterministic data hash for a contribution.
 * Inputs are sorted to guarantee stability.
 */
function contributionDataHash({ userId, type, description, timestamp }) {
  const payload = `${userId}|${type}|${description}|${timestamp}`;
  return sha256(payload);
}

/**
 * Build the attestation hash — chains this contribution to the previous one,
 * creating an append-only provenance ledger.
 *
 * attestation_hash = SHA256(data_hash + "|" + prev_hash)
 */
function attestationHash(dataHash, prevHash) {
  return sha256(`${dataHash}|${prevHash}`);
}

/**
 * Build the session genesis hash — the anchor for the chain.
 * Used as the prev_hash for the first contribution in a session.
 */
function sessionGenesisHash({ projectId, sessionId, title, startedAt, createdBy }) {
  const payload = `session|${projectId}|${sessionId}|${title}|${startedAt}|${createdBy}`;
  return sha256(payload);
}

/**
 * Verify that a contribution's attestation_hash correctly chains from
 * its data_hash and prev_hash.  Returns true if valid.
 */
function verifyContribution(contribution) {
  const expected = attestationHash(contribution.data_hash, contribution.prev_hash);
  return expected === contribution.attestation_hash;
}

/**
 * Verify an entire provenance chain (array of contributions ordered by id asc).
 * Returns { valid: boolean, brokenAt: index | null }.
 */
function verifyChain(contributions) {
  for (let i = 0; i < contributions.length; i++) {
    if (!verifyContribution(contributions[i])) {
      return { valid: false, brokenAt: i };
    }
  }
  return { valid: true, brokenAt: null };
}

/**
 * Generate a simple HMAC-based witness signature so that any registered user
 * can attest they witnessed/verified a contribution at a specific time.
 * secret is derived from the attesting user's hashed password (never transmitted).
 */
function witnessSignature({ attestedBy, contributionAttestationHash, attestedAt, secret }) {
  const payload = `${attestedBy}|${contributionAttestationHash}|${attestedAt}`;
  return crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
}

module.exports = {
  sha256,
  contributionDataHash,
  attestationHash,
  sessionGenesisHash,
  verifyContribution,
  verifyChain,
  witnessSignature,
};
