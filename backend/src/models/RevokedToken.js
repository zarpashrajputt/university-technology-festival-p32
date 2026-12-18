'use strict';

const mongoose = require('mongoose');

/**
 * Server-side denylist for logged-out sessions. Each JWT carries a unique
 * `jti`; logout records that jti here so replaying the old token (cookie or
 * Bearer) is rejected with 401 even though the signature is still valid.
 * Documents self-delete at the token's own expiry via the TTL index.
 */
const revokedTokenSchema = new mongoose.Schema(
  {
    jti: { type: String, required: true, unique: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.RevokedToken || mongoose.model('RevokedToken', revokedTokenSchema);
