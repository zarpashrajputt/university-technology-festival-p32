'use strict';
const mongoose = require('mongoose');
const invitationSchema = new mongoose.Schema({
  event: { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true, index: true },
  eventCode: { type: String, required: true, index: true },
  team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true, index: true },
  teamName: { type: String, required: true },
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  createdAt: { type: Date, required: true },
  outcome: { type: String, enum: ['pending', 'accepted', 'declined', 'revoked', 'expired'], required: true, default: 'pending', index: true },
  resolvedAt: { type: Date, default: null },
}, { timestamps: false });
invitationSchema.index({ team: 1, recipient: 1 }, { unique: true, partialFilterExpression: { outcome: 'pending' } });
module.exports = mongoose.models.Invitation || mongoose.model('Invitation', invitationSchema);
